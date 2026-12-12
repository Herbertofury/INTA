use serde::de::{self, Deserialize, Deserializer, MapAccess, Visitor};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    fmt,
    io::{Read, Write},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

pub const INPUT: usize = 16 * 1024 * 1024;
const OUTPUT: usize = 16 * 1024;
const DEADLINE: Duration = Duration::from_secs(10);
const FAIL: &str = "ExifTool did not return an accepted result.";

pub fn snapshot(source: impl Read) -> Result<Vec<u8>, &'static str> {
    let mut bytes = Vec::new();
    source
        .take(INPUT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "Failed to read the selected image.")?;
    if bytes.len() > INPUT
        || !(bytes.starts_with(&[0xff, 0xd8, 0xff]) || bytes.starts_with(b"\x89PNG\r\n\x1a\n"))
    {
        return Err("Select a bounded JPEG or PNG image.");
    }
    Ok(bytes)
}

pub fn project(mut command: Command, bytes: Vec<u8>) -> Result<String, &'static str> {
    command
        .args([
            "-config",
            "",
            "-j",
            "-n",
            "-a",
            "-G1:4",
            "-s",
            "-FileType",
            "-ImageWidth",
            "-ImageHeight",
            "-Orientation",
            "-BitsPerSample",
            "-ColorComponents",
            "-ColorType",
            "-BitDepth",
            "-Error",
            "-Warning",
            "-",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|_| FAIL)?;
    let mut stdin = child.stdin.take().expect("piped stdin");
    let stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    // Any backend diagnostic invalidates the projection. Don't collect or
    // forward its content; it may contain private metadata or paths.
    let diagnostic = thread::spawn(move || stderr.read(&mut [0_u8; 1]));
    let input = thread::spawn(move || stdin.write_all(&bytes));
    let output = thread::spawn(move || {
        let mut buffer = Vec::new();
        stdout.take(OUTPUT as u64 + 1).read_to_end(&mut buffer)?;
        Ok::<_, std::io::Error>(buffer)
    });
    let end = Instant::now() + DEADLINE;
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(None) if Instant::now() < end => thread::sleep(Duration::from_millis(10)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(FAIL);
            }
        }
    }
    // A reviewed backend should not create a descendant, but don't block on a
    // pipe inherited by any other process after the direct child terminates.
    while !input.is_finished() || !output.is_finished() || !diagnostic.is_finished() {
        if Instant::now() >= end {
            return Err(FAIL);
        }
        thread::sleep(Duration::from_millis(5));
    }
    if diagnostic.join().map_err(|_| FAIL)?.map_err(|_| FAIL)? != 0 {
        return Err("ExifTool reported a backend diagnostic; no shareable report was produced.");
    }
    input.join().map_err(|_| FAIL)?.map_err(|_| FAIL)?;
    let data = output.join().map_err(|_| FAIL)?.map_err(|_| FAIL)?;
    if data.len() > OUTPUT {
        return Err(FAIL);
    }
    summarize(&data)
}

struct Tags(BTreeMap<String, Value>);
impl<'de> Deserialize<'de> for Tags {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Unique;
        impl<'de> Visitor<'de> for Unique {
            type Value = Tags;
            fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                f.write_str("one set of unique ExifTool tags")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Tags, A::Error> {
                let mut tags = BTreeMap::new();
                while let Some((k, v)) = map.next_entry()? {
                    if tags.insert(k, v).is_some() || tags.len() > 64 {
                        return Err(de::Error::custom("ambiguous tags"));
                    }
                }
                Ok(Tags(tags))
            }
        }
        d.deserialize_map(Unique)
    }
}

fn summarize(bytes: &[u8]) -> Result<String, &'static str> {
    let [Tags(map)]: [Tags; 1] = serde_json::from_slice(bytes).map_err(|_| FAIL)?;
    if map.get("SourceFile").and_then(Value::as_str) != Some("-") {
        return Err(FAIL);
    }
    let mut file_type = None;
    let mut facts = Vec::new();
    let mut width = false;
    let mut height = false;
    for (key, value) in &map {
        let parts: Vec<_> = key.split(':').collect();
        let (group, copy, tag) = match parts.as_slice() {
            [group, tag] => (*group, None, *tag),
            [group, copy, tag] => (
                *group,
                Some(
                    copy.strip_prefix("Copy")
                        .and_then(|s| s.parse::<u16>().ok())
                        .filter(|n| (1..=64).contains(n))
                        .ok_or(FAIL)?,
                ),
                *tag,
            ),
            _ => continue,
        };
        if matches!(tag, "Warning" | "Error") {
            return Err(
                "ExifTool reported an image warning or error; no shareable report was produced.",
            );
        }
        if group == "File" && copy.is_none() && tag == "FileType" {
            file_type = value.as_str().filter(|s| matches!(*s, "JPEG" | "PNG"));
            continue;
        }
        // Only fixed technical data. A group and occurrence are never emitted
        // for a tag outside the allowlist, regardless of what the image embeds.
        let allowed = match (group, tag) {
            ("File" | "PNG", "ImageWidth" | "ImageHeight") => 1..=1_000_000,
            ("File", "BitsPerSample" | "ColorComponents") | ("PNG", "BitDepth") => 1..=64,
            ("PNG", "ColorType") => 0..=6,
            ("IFD0" | "IFD1" | "XMP-tiff", "Orientation") => 1..=8,
            _ => continue,
        };
        let number = value.as_u64().filter(|n| allowed.contains(n)).ok_or(FAIL)?;
        width |= tag == "ImageWidth";
        height |= tag == "ImageHeight";
        facts.push(json!({"group":group,"copy":copy,"tag":tag,"value":number}));
    }
    if !width || !height || file_type.is_none() {
        return Err("Only verified JPEG and PNG image structures are supported.");
    }
    Ok(
        json!({"schema":1,"scope":"shareable-image-structure","imageType":file_type,"tags":facts})
            .to_string(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_duplicate_json_keys_instead_of_silently_overwriting() {
        assert!(summarize(br#"[{"SourceFile":"-","File:FileType":"JPEG","File:ImageWidth":4,"File:ImageWidth":8,"File:ImageHeight":4}]"#).is_err());
    }

    #[test]
    fn rejects_warnings_and_non_numeric_values_without_revealing_them() {
        for injected in [
            r#""ExifTool:Warning":"sensitive path","File:ImageHeight":5"#,
            r#""File:ImageHeight":"private text""#,
            r#""File:ImageHeight":-5"#,
        ] {
            let bytes = format!(
                r#"[{{"SourceFile":"-","File:FileType":"JPEG","File:ImageWidth":4,{injected}}}]"#
            );
            assert!(summarize(bytes.as_bytes()).is_err());
        }
    }

    #[test]
    fn never_serializes_tags_outside_the_fixed_numeric_structure() {
        let bytes = br#"[{"SourceFile":"-","File:FileType":"PNG","PNG:ImageWidth":3,"PNG:ImageHeight":1,"IFD0:Artist":"private value","GPS:GPSLatitude":41.825,"File:FileName":"secret.jpeg","Unknown:ImageWidth":75}]"#;
        let report = summarize(bytes).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&report).unwrap()["tags"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        for text in ["SourceFile", "Artist", "secret", "GPS", "Unknown", "75"] {
            assert!(!report.contains(text), "{text}");
        }
    }
}

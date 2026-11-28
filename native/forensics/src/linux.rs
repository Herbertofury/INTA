use serde::de::{self, Deserialize, Deserializer, MapAccess, Visitor};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    ffi::{CString, OsString},
    fmt,
    fs::{File, OpenOptions},
    io::{Read, Write},
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::{
            ffi::OsStrExt,
            fs::{MetadataExt, OpenOptionsExt},
        },
    },
    path::{Component, Path},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const INPUT: usize = 16 * 1024 * 1024;
const OUTPUT: usize = 16 * 1024;
const PROGRAM: u64 = 32 * 1024 * 1024;
const DEADLINE: Duration = Duration::from_secs(10);
const FAIL: &str = "ExifTool did not return an accepted result.";
const UNSAFE: &str =
    "Select an ordinary case-local file without links, mount changes or traversal.";

fn ordinary(path: &Path, dir: bool) -> bool {
    path.is_absolute()
        && path.canonicalize().is_ok_and(|p| p == path)
        && path
            .metadata()
            .is_ok_and(|m| if dir { m.is_dir() } else { m.is_file() })
}

fn case_file(root: &Path, relative: &Path) -> Result<File, &'static str> {
    if !ordinary(root, true)
        || relative.as_os_str().is_empty()
        || !relative
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err(UNSAFE);
    }
    let directory = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC)
        .open(root)
        .map_err(|_| UNSAFE)?;
    let name = CString::new(relative.as_os_str().as_bytes()).map_err(|_| UNSAFE)?;
    // The Linux ABI defines a zero-filled open_how as valid (mode stays zero).
    let mut how: libc::open_how = unsafe { std::mem::zeroed() };
    // O_PATH does not open a device or FIFO for I/O. Check the pinned inode
    // before re-opening it read-only via its own procfs descriptor.
    how.flags = (libc::O_PATH | libc::O_CLOEXEC) as u64;
    how.resolve = libc::RESOLVE_BENEATH
        | libc::RESOLVE_NO_SYMLINKS
        | libc::RESOLVE_NO_MAGICLINKS
        | libc::RESOLVE_NO_XDEV;
    // Linux resolves the entire file relative to the already-open case directory,
    // rejecting traversal and symlink races without a path/handle check gap.
    let fd = unsafe {
        libc::syscall(
            libc::SYS_openat2,
            directory.as_raw_fd(),
            name.as_ptr(),
            &how,
            size_of::<libc::open_how>(),
        )
    };
    if fd < 0 {
        return Err(UNSAFE);
    }
    let selected = unsafe { File::from_raw_fd(fd as i32) };
    let info = selected.metadata().map_err(|_| UNSAFE)?;
    if !info.is_file() || info.nlink() != 1 {
        return Err(UNSAFE);
    }
    let opened = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOATIME | libc::O_NONBLOCK | libc::O_CLOEXEC)
        .open(format!("/proc/self/fd/{}", selected.as_raw_fd()))
        .map_err(|_| UNSAFE)?;
    if !opened.metadata().is_ok_and(|m| {
        m.is_file() && m.nlink() == 1 && m.ino() == info.ino() && m.dev() == info.dev()
    }) {
        return Err(UNSAFE);
    }
    Ok(opened)
}

fn check_backend(tool: &Path, pin: &str, library: Option<&Path>) -> Result<(), &'static str> {
    let invalid =
        "Select a verified ExifTool binary and its exact SHA-256 from a trusted installation.";
    if !ordinary(tool, false)
        || tool.file_name().is_none_or(|s| s != "exiftool")
        || pin.len() != 64
        || !pin
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        || library.is_some_and(|path| {
            !ordinary(path, true) || path.as_os_str().as_bytes().contains(&b':')
        })
    {
        return Err(invalid);
    }
    let mut file = File::open(tool).map_err(|_| invalid)?;
    if !file
        .metadata()
        .is_ok_and(|m| (1..=PROGRAM).contains(&m.len()))
    {
        return Err(invalid);
    }
    let mut digest = Sha256::new();
    let mut bounded = Read::by_ref(&mut file).take(PROGRAM + 1);
    let mut buffer = [0u8; 8192];
    loop {
        let count = bounded.read(&mut buffer).map_err(|_| invalid)?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
    }
    let hex = digest
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    if bounded.limit() == 0 || bounded.limit() == PROGRAM + 1 || hex != pin {
        return Err(invalid);
    }
    Ok(())
}

fn exiftool(tool: &Path, library: Option<&Path>, bytes: Vec<u8>) -> Result<Vec<u8>, &'static str> {
    let mut command = Command::new(tool);
    command
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .env("LC_ALL", "C")
        .current_dir("/")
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
        .stderr(Stdio::null());
    if let Some(library) = library {
        command.env("PERL5LIB", library);
    }
    let mut child = command.spawn().map_err(|_| FAIL)?;
    let mut stdin = child.stdin.take().expect("piped stdin");
    let stdout = child.stdout.take().expect("piped stdout");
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
    while !input.is_finished() || !output.is_finished() {
        if Instant::now() >= end {
            return Err(FAIL);
        }
        thread::sleep(Duration::from_millis(5));
    }
    input.join().map_err(|_| FAIL)?.map_err(|_| FAIL)?;
    let data = output.join().map_err(|_| FAIL)?.map_err(|_| FAIL)?;
    if data.len() > OUTPUT {
        return Err(FAIL);
    }
    Ok(data)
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

pub fn run(args: &[OsString]) -> Result<String, &'static str> {
    let ([operation, root, relative, tool, pin], libraries) =
        args.split_at_checked(5).ok_or("Use --help.")?
    else {
        return Err("Use --help.");
    };
    if operation != "read-image" || libraries.len() > 1 {
        return Err("Use --help.");
    }
    let root = Path::new(root);
    let relative = Path::new(relative);
    let tool = Path::new(tool);
    let library = libraries.first().map(Path::new);
    let pin = pin.to_str().ok_or("Invalid backend digest.")?;
    check_backend(tool, pin, library)?;
    let input = case_file(root, relative)?;
    if !input
        .metadata()
        .is_ok_and(|m| (1..=INPUT as u64).contains(&m.len()))
    {
        return Err("Image must have between 1 byte and 16 MiB.");
    }
    let mut bytes = Vec::new();
    input
        .take(INPUT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| UNSAFE)?;
    if bytes.len() > INPUT
        || !(bytes.starts_with(&[0xff, 0xd8, 0xff]) || bytes.starts_with(b"\x89PNG\r\n\x1a\n"))
    {
        return Err("Select a bounded JPEG or PNG image.");
    }
    summarize(&exiftool(tool, library, bytes)?)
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

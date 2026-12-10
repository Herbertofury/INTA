use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value, json};
use std::{
    collections::HashSet,
    fmt::Write,
    io::Read,
    process::{Command, Stdio},
};
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};

const CATALOG: &str = include_str!("../../../../../data/news-sources.json");
const BUNDLED: &str = include_str!("../../../../../data/news-digest.json");
const PUBLISHED_URL: &str = "https://herbertofury.github.io/INTA/news-digest.json";
const MAX_BYTES: usize = 512 * 1024;

fn download() -> Result<Vec<u8>> {
    #[cfg(windows)]
    let mut curl = {
        use std::os::windows::process::CommandExt;
        let mut cmd = Command::new(crate::tool_actions::system_dir()?.join("System32/curl.exe"));
        // CREATE_NO_WINDOW. Only an explicit News refresh creates this process.
        cmd.creation_flags(0x08000000);
        cmd
    };
    #[cfg(not(windows))]
    let mut curl = Command::new("curl");

    // Do not load a user's curl config, follow redirects, or send credentials.
    // Apply independent stream bounds even with older curl builds.
    let mut process = curl
        .args([
            "--disable",
            "--fail",
            "--silent",
            "--proto",
            "=https",
            "--globoff",
            "--connect-timeout",
            "4",
            "--max-time",
            "8",
            "--max-filesize",
            &MAX_BYTES.to_string(),
            "--",
            PUBLISHED_URL,
        ])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped())
        .spawn()
        .context("Unable to open the published news snapshot")?;

    let mut data = Vec::new();
    let read = process
        .stdout
        .take()
        .context("Unable to open the news response stream")?
        .take(MAX_BYTES as u64 + 1)
        .read_to_end(&mut data);
    if read.is_err() || data.len() > MAX_BYTES {
        let _ = process.kill();
    }
    let status = process.wait()?;
    read?;
    ensure!(
        status.success() && data.len() <= MAX_BYTES,
        "The published news request failed"
    );
    Ok(data)
}

fn known_sources(catalog: &Value) -> Result<HashSet<&str>> {
    ensure!(
        catalog["schemaVersion"] == 1,
        "Unknown News source catalog version"
    );
    let sources = catalog["sources"]
        .as_array()
        .context("News source catalog is missing its sources")?;
    Ok(sources
        .iter()
        .filter_map(|source| source["id"].as_str())
        .collect())
}

fn digest(bytes: &[u8], known: &HashSet<&str>) -> Result<(Value, OffsetDateTime)> {
    ensure!(bytes.len() <= MAX_BYTES, "News digest is too large");
    let mut digest: Value = serde_json::from_slice(bytes)?;
    ensure!(
        digest["schemaVersion"] == 1 && digest["sources"].is_array(),
        "Unknown News digest format"
    );
    let generated = OffsetDateTime::parse(
        digest["generatedAt"]
            .as_str()
            .context("Missing News date")?,
        &Rfc3339,
    )?;
    let items = digest["items"]
        .as_array_mut()
        .context("News digest is missing its articles")?;
    ensure!(
        items.len() <= 1024,
        "News digest contains too many articles"
    );
    let mut ids = HashSet::new();
    items.retain(|item| {
        item["sourceId"].as_str().is_some_and(|s| known.contains(s))
            && item["title"]
                .as_str()
                .is_some_and(|title| !title.trim().is_empty() && title.len() <= 1024)
            && item["url"].as_str().is_some_and(|url| {
                url.starts_with("https://")
                    && url.len() <= 2048
                    && !url.chars().any(|c| c.is_control() || c.is_whitespace())
            })
            && item["id"].as_str().is_some_and(|id| {
                id.len() <= 96
                    && !id.is_empty()
                    && id
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
                    && ids.insert(id.to_owned())
            })
    });
    ensure!(
        !items.is_empty(),
        "The News digest contains no usable articles"
    );
    Ok((digest, generated))
}

fn select(
    bundled: (Value, OffsetDateTime),
    published: Result<(Value, OffsetDateTime)>,
) -> (Value, &'static str) {
    match published {
        Ok((_, received)) if received > OffsetDateTime::now_utc() + Duration::days(1) => {
            (bundled.0, "unavailable")
        }
        Ok((latest, received)) if received >= bundled.1 => (latest, "published"),
        Ok(_) => (bundled.0, "published-older"),
        Err(_) => (bundled.0, "unavailable"),
    }
}

pub(crate) fn command(args: &[String]) -> Result<Value> {
    let catalog: Value = serde_json::from_str(CATALOG)?;
    let known = known_sources(&catalog)?;
    let bundled = digest(BUNDLED.as_bytes(), &known)?;
    if args == ["rescue-edition"] {
        let mut text = format!(
            "INTA NEWS | OFFLINE EDITION\r\nEdition: {}\r\nPublisher updates require connectivity on an INTA client.\r\n\r\n",
            bundled.0["generatedAt"]
                .as_str()
                .context("Missing edition date")?
        );
        for item in bundled.0["items"].as_array().context("Missing stories")? {
            let source = catalog["sources"]
                .as_array()
                .and_then(|sources| sources.iter().find(|entry| entry["id"] == item["sourceId"]))
                .context("Missing article source")?;
            let safe = |value: &Value| {
                value
                    .as_str()
                    .unwrap_or_default()
                    .replace(char::is_control, " ")
            };
            write!(
                text,
                "{} | {}\r\n{}\r\n{}\r\n\r\n",
                safe(&item["date"]),
                safe(&source["name"]),
                safe(&item["title"]),
                safe(&item["url"])
            )?;
        }
        return Ok(json!({"schemaVersion":1,"generatedAt":bundled.0["generatedAt"],"text":text}));
    }
    let mut published_at = None;
    let (edition, status) = match args {
        [verb] if verb == "snapshot" => (bundled.0, "bundled"),
        [verb] if verb == "refresh" => {
            let published = download().and_then(|body| digest(&body, &known));
            published_at = published
                .as_ref()
                .ok()
                .map(|(body, _)| body["generatedAt"].clone());
            select(bundled, published)
        }
        [verb, terms @ ..] if verb == "search" && !terms.is_empty() => {
            let query = terms.join(" ").to_lowercase();
            ensure!(query.len() <= 256, "News search must be at most 256 bytes");
            let mut edition = bundled.0;
            edition["items"].as_array_mut().unwrap().retain(|item| {
                let source = catalog["sources"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|entry| entry["id"] == item["sourceId"]);
                let haystack = [
                    item["title"].as_str(),
                    item["summary"].as_str(),
                    item["sourceId"].as_str(),
                    source.and_then(|entry| entry["name"].as_str()),
                ]
                .iter()
                .flatten()
                .copied()
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase();
                query.split_whitespace().all(|term| haystack.contains(term))
            });
            (edition, "bundled")
        }
        _ => bail!("Use news snapshot, news search QUERY, news refresh, or news rescue-edition"),
    };
    Ok(
        json!({"schemaVersion":1, "editionStatus":status, "publishedAt":published_at, "catalog":catalog, "digest":edition}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_bundled_edition_when_published_is_older_or_unavailable() {
        let moment = OffsetDateTime::UNIX_EPOCH;
        let bundled = || (json!({"id":"bundle"}), moment);
        let latest = || json!({"id":"latest"});
        assert_eq!(select(bundled(), Ok((latest(), moment))).1, "published");
        assert_eq!(
            select(bundled(), Ok((latest(), moment - Duration::seconds(1)))).1,
            "published-older"
        );
        assert_eq!(
            select(bundled(), Ok((latest(), moment + Duration::seconds(1)))).0["id"],
            "latest"
        );
        assert_eq!(
            select(bundled(), Err(anyhow::anyhow!("offline"))).0["id"],
            "bundle"
        );
    }

    #[test]
    fn embeds_the_canonical_sources_and_finds_the_news_offline() -> Result<()> {
        let edition = command(&["snapshot".into()])?;
        assert_eq!(edition["editionStatus"], "bundled");
        let article = &edition["digest"]["items"][0];
        let title = article["title"].as_str().unwrap();
        let matched = command(&["search".into(), title.into()])?;
        assert!(
            matched["digest"]["items"]
                .as_array()
                .unwrap()
                .iter()
                .any(|item| item["id"] == article["id"])
        );
        assert_eq!(
            command(&["search".into(), "notarealnewssearch000404".into()])?["digest"]["items"],
            json!([])
        );
        Ok(())
    }
}

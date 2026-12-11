//! Offline review desk for the bundled INTA catalog and news edition.
pub const TOOLS: &str = include_str!("../../../data/tools.json");
pub const ROUTES: &str = include_str!("../../../data/tool-access.json");
pub const NEWS: &str = include_str!("../../../data/news-digest.json");
pub const PUBLISHERS: &str = include_str!("../../../data/news-sources.json");

use rusqlite::{Connection, params};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use url::Url;

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shelf {
    Tools,
    News,
    Queue,
}

/// Immutable, provenance-preserving snapshot. A review may outlive a feed item.
pub struct Entry {
    pub key: String,
    pub title: String,
    pub date: String,
    pub source: String,
    pub summary: String,
    pub url: String,
    pub version: String,
    pub raw: String,
    search: String,
    pub shelf: Shelf,
    pub retained: bool,
}

fn field(record: &Value, key: &str) -> Result<String> {
    record[key]
        .as_str()
        .filter(|s| !s.trim().is_empty() && !s.contains(['\r', '\n', '\0']))
        .map(str::to_owned)
        .ok_or_else(|| format!("Missing or invalid {key}").into())
}

impl Entry {
    fn read(raw: String, retained: bool) -> Result<Self> {
        let record: Value = serde_json::from_str(&raw)?;
        let item = &record["item"];
        let support = &record["evidence"];
        let (shelf, kind, title, date, source, summary, url) = match record["type"].as_str() {
            Some("tool") => (
                Shelf::Tools,
                "tool",
                field(item, "name")?,
                field(item, "reviewedAt")?,
                field(item, "category")?,
                field(item, "summary")?,
                field(item, "sourceUrl")?,
            ),
            Some("news") => (
                Shelf::News,
                "news",
                field(item, "title")?,
                field(item, "date")?,
                field(support, "name")?,
                field(support, "description")?,
                field(item, "url")?,
            ),
            _ => return Err("Unknown record kind".into()),
        };
        let parsed = Url::parse(&url)?;
        if parsed.scheme() != "https"
            || !parsed.username().is_empty()
            || parsed.password().is_some()
            || parsed.domain().is_none()
            || parsed.port().is_some()
        {
            return Err("Invalid source link".into());
        }
        let key = format!("{kind}:{}", field(item, "id")?);
        let version = format!("{:x}", Sha256::digest(raw.as_bytes()));
        let search = raw.to_lowercase();
        Ok(Self {
            key,
            title,
            date,
            source,
            summary,
            url,
            version,
            raw,
            search,
            shelf,
            retained,
        })
    }

    /// Deliberately excludes review metadata and all operator state.
    pub fn citation(&self) -> String {
        format!(
            "{}\n{} · {}\n{}",
            self.title, self.source, self.date, self.url
        )
    }
}

pub struct Library {
    pub entries: Vec<Entry>,
    pub edition: String,
    queued: HashSet<String>,
    db: Connection,
}

impl Library {
    pub fn local() -> Result<Self> {
        let base = std::path::PathBuf::from(
            std::env::var_os("LOCALAPPDATA").ok_or("Missing local profile directory")?,
        )
        .join("INTA")
        .join("Admin");
        std::fs::create_dir_all(&base)?;
        Self::open(Connection::open(base.join("review-v1.sqlite3"))?)
    }

    pub fn open(db: Connection) -> Result<Self> {
        let routes: Value = serde_json::from_str(ROUTES)?;
        let publishers: Value = serde_json::from_str(PUBLISHERS)?;
        let digest: Value = serde_json::from_str(NEWS)?;
        let edition = field(&digest, "generatedAt")?;
        let mut entries = Vec::new();
        let mut ids = HashSet::new();
        let mut add = |kind: &str, item: &Value, evidence: &Value| -> Result<()> {
            if !evidence.is_object() {
                return Err("Missing record evidence".into());
            }
            let raw = serde_json::to_string_pretty(
                &serde_json::json!({"type":kind, "item":item,"evidence":evidence}),
            )?;
            let entry = Entry::read(raw, false)?;
            if !ids.insert(entry.key.clone()) {
                return Err("Duplicate ID in edition".into());
            }
            entries.push(entry);
            Ok(())
        };
        for item in serde_json::from_str::<Vec<Value>>(TOOLS)? {
            add("tool", &item, &routes["tools"][field(&item, "id")?])?;
        }
        let sources: HashMap<_, _> = publishers["sources"]
            .as_array()
            .ok_or("Missing sources")?
            .iter()
            .map(|source| Ok((field(source, "id")?, source)))
            .collect::<Result<_>>()?;
        for item in digest["items"].as_array().ok_or("Missing digest")? {
            let source = sources
                .get(&field(item, "sourceId")?)
                .ok_or("Unknown news source")?;
            add("news", item, source)?;
        }
        db.execute_batch("CREATE TABLE IF NOT EXISTS review (
            version TEXT PRIMARY KEY, snapshot TEXT NOT NULL, added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) STRICT;")?;
        let mut queued = HashSet::new();
        let live: HashSet<_> = entries.iter().map(|e| e.version.clone()).collect();
        {
            let mut select =
                db.prepare("SELECT version,snapshot FROM review ORDER BY added_at DESC")?;
            let mut rows = select.query([])?;
            while let Some(row) = rows.next()? {
                let version: String = row.get(0)?;
                let item = Entry::read(row.get(1)?, true)?;
                if item.version != version {
                    return Err("Review snapshot hash mismatch".into());
                }
                if !live.contains(&version) {
                    entries.push(item);
                }
                queued.insert(version);
            }
        }
        Ok(Self {
            entries,
            edition,
            queued,
            db,
        })
    }
    pub fn queued(&self, i: usize) -> bool {
        self.queued.contains(&self.entries[i].version)
    }
    pub fn queue_count(&self) -> usize {
        self.queued.len()
    }
    pub fn matches(&self, shelf: Shelf, text: &str) -> Vec<usize> {
        let search = text.to_lowercase();
        let words: Vec<_> = search.split_whitespace().collect();
        self.entries
            .iter()
            .enumerate()
            .filter(|(i, e)| match shelf {
                Shelf::Queue => self.queued(*i),
                _ => !e.retained && e.shelf == shelf,
            })
            .filter(|(_, e)| words.iter().all(|word| e.search.contains(word)))
            .map(|(i, _)| i)
            .collect()
    }
    pub fn toggle(&mut self, i: usize) -> Result<()> {
        let entry = self.entries.get(i).ok_or("No selection")?;
        if self.queued(i) {
            if self
                .db
                .execute("DELETE FROM review WHERE version=?1", [&entry.version])?
                != 1
            {
                return Err("Review changed in another window. Reopen Admin.".into());
            }
            self.queued.remove(&entry.version);
        } else {
            self.db.execute(
                "INSERT INTO review(version,snapshot) VALUES(?1,?2)",
                params![entry.version, entry.raw],
            )?;
            self.queued.insert(entry.version.clone());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog_and_publisher_search() -> Result<()> {
        let lib = Library::open(Connection::open_in_memory()?)?;
        assert_eq!(
            lib.matches(Shelf::Tools, "").len(),
            serde_json::from_str::<Vec<Value>>(TOOLS)?.len()
        );
        assert_eq!(
            lib.matches(Shelf::News, "").len(),
            serde_json::from_str::<Value>(NEWS)?["items"]
                .as_array()
                .unwrap()
                .len()
        );
        let i = lib.matches(Shelf::Tools, "DeFender builtin-scan")[0];
        assert_eq!(lib.entries[i].key, "tool:defender-offline");
        assert!(
            lib.entries[i]
                .citation()
                .contains("https://learn.microsoft.com/")
        );
        for entry in &lib.entries {
            assert!(entry.citation().ends_with(&entry.url));
        }
        Ok(())
    }

    #[test]
    fn queue_survives_editions_and_checks_integrity() -> Result<()> {
        let mut lib = Library::open(Connection::open_in_memory()?)?;
        let i = lib.matches(Shelf::News, "")[0];
        lib.toggle(i)?;
        let mut lib = Library::open(lib.db)?;
        assert!(lib.queued(i));
        let mut past: Value = serde_json::from_str(&lib.entries[i].raw)?;
        past["item"]["title"] = Value::String("Previous editorial title".into());
        let past = Entry::read(past.to_string(), true)?;
        lib.db.execute(
            "INSERT INTO review(version,snapshot) VALUES(?1,?2)",
            params![past.version, past.raw],
        )?;
        lib.toggle(i)?;
        let mut lib = Library::open(lib.db)?;
        let saved = lib.matches(Shelf::Queue, "Previous editorial title")[0];
        assert!(lib.entries[saved].retained);
        assert!(!lib.matches(Shelf::News, "").contains(&saved));
        lib.toggle(saved)?;
        assert_eq!(lib.queue_count(), 0);
        lib.toggle(i)?;
        lib.db.execute("UPDATE review SET version='mismatch'", [])?;
        assert!(Library::open(lib.db).is_err());
        Ok(())
    }

    #[test]
    fn reject_unsafe_urls_and_uncommitted_updates() -> Result<()> {
        let mut lib = Library::open(Connection::open_in_memory()?)?;
        let mut item: Value = serde_json::from_str(&lib.entries[0].raw)?;
        for unsafe_url in [
            "javascript:void(0)",
            "file:///dev/null",
            "https://account:password@host/",
            "https://127.0.0.1/",
        ] {
            item["item"]["sourceUrl"] = Value::String(unsafe_url.to_string());
            assert!(Entry::read(item.to_string(), false).is_err());
        }
        lib.db.execute_batch("PRAGMA query_only=ON")?;
        assert!(lib.toggle(0).is_err());
        assert!(!lib.queued(0));
        Ok(())
    }
}

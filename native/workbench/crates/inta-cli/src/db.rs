use anyhow::{Context, Result, bail};
use rusqlite::{Connection, TransactionBehavior, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{env, fs, path::PathBuf, time::Duration};

const TOOLS: &str = include_str!(concat!(env!("OUT_DIR"), "/tools.json"));
const JOBS: &str = include_str!("../../../../../data/jobs.json");
const METHODS: &str = include_str!("../../../../../data/methods.json");

pub fn data_dir() -> Result<PathBuf> {
    if let Some(path) = env::var_os("INTA_DATA_DIR") {
        let path = PathBuf::from(path);
        anyhow::ensure!(path.is_absolute(), "INTA_DATA_DIR must be absolute");
        return Ok(path);
    }
    let exe = env::current_exe()?;
    let base = exe.parent().context("Application directory missing")?;
    if base.join("inta-portable.marker").is_file() {
        return Ok(base.join("state"));
    }
    Ok(PathBuf::from(
        env::var_os("LOCALAPPDATA").context("Set INTA_DATA_DIR for this environment")?,
    )
    .join("INTA")
    .join("state"))
}
pub fn open() -> Result<Connection> {
    let dir = data_dir()?;
    fs::create_dir_all(&dir)?;
    let mut c = Connection::open(dir.join("technician.sqlite3"))?;
    c.busy_timeout(Duration::from_secs(12))?;
    prepare(&mut c)?;
    Ok(c)
}

fn prepare(c: &mut Connection) -> Result<()> {
    let version: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version > 1 {
        bail!("This database requires a newer INTA build")
    }
    let mut hasher = Sha256::new();
    for input in [
        b"catalog-schema-1".as_slice(),
        TOOLS.as_bytes(),
        JOBS.as_bytes(),
        METHODS.as_bytes(),
    ] {
        hasher.update(input);
    }
    let fingerprint = format!("{:x}", hasher.finalize());
    if version == 1
        && c.query_row(
            "SELECT EXISTS(SELECT 1 FROM metadata WHERE key='catalog' AND value=?)
        AND EXISTS(SELECT 1 FROM metadata WHERE key='maintenance-v2' AND value=date('now'))",
            [&fingerprint],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Ok(());
    }
    let tx = c.transaction_with_behavior(TransactionBehavior::Immediate)?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL,id TEXT NOT NULL,title TEXT NOT NULL,summary TEXT NOT NULL,category TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(kind,id));
        CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(title,id,body,tokenize='unicode61');
        CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,at TEXT NOT NULL,operation TEXT NOT NULL,state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,scenario TEXT NOT NULL,created TEXT NOT NULL,steps TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS run_plans(id TEXT PRIMARY KEY,stages TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tweaks(id TEXT PRIMARY KEY,before_value TEXT NOT NULL,phase TEXT NOT NULL);
        PRAGMA user_version=1;")?;
    let current: String = tx.query_row(
        "SELECT COALESCE((SELECT value FROM metadata WHERE key='catalog'),'')",
        [],
        |r| r.get(0),
    )?;
    if current != fingerprint {
        tx.execute_batch("DELETE FROM records; DELETE FROM search;")?;
        for (kind, src) in [("tool", TOOLS), ("job", JOBS), ("method", METHODS)] {
            let root: Value = serde_json::from_str(src)?;
            let rows = if kind == "method" {
                &root["methods"]
            } else {
                &root
            };
            for row in rows
                .as_array()
                .context("Catalog source must contain a list")?
            {
                let id = row["id"].as_str().context("Missing catalog ID")?;
                let title = row["name"]
                    .as_str()
                    .or(row["title"].as_str())
                    .context("Missing catalog title")?;
                let category = row["category"].as_str().unwrap_or("");
                tx.execute("INSERT INTO records(kind,id,title,summary,category,payload) VALUES(?,?,?,?,?,?)",params![kind,id,title,row["summary"].as_str().unwrap_or(""),category,row.to_string()])?;
                let rowid = tx.last_insert_rowid();
                let mut terms = String::new();
                collect_text(row, &mut terms);
                tx.execute(
                    "INSERT INTO search(rowid,title,id,body) VALUES(?,?,?,?)",
                    params![rowid, title, id, terms],
                )?;
            }
        }
        tx.execute(
            "INSERT OR REPLACE INTO metadata VALUES('catalog',?)",
            [fingerprint],
        )?;
    }
    tx.execute(
        "DELETE FROM events WHERE at < strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days')",
        [],
    )?;
    tx.execute(
        "DELETE FROM runs WHERE created < strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days')",
        [],
    )?;
    tx.execute(
        "DELETE FROM run_plans WHERE id NOT IN (SELECT id FROM runs)",
        [],
    )?;
    tx.execute(
        "INSERT OR REPLACE INTO metadata VALUES('maintenance-v2',date('now'))",
        [],
    )?;
    tx.commit()?;
    Ok(())
}
fn collect_text(v: &Value, out: &mut String) {
    match v {
        Value::String(s) => {
            out.push(' ');
            out.push_str(s);
        }
        Value::Object(m) => m.values().for_each(|x| collect_text(x, out)),
        Value::Array(a) => a.iter().for_each(|x| collect_text(x, out)),
        _ => (),
    }
}
fn prefix_catalog_words(words: &[&str]) -> String {
    words.iter().map(|w| format!("\"{w}\"*")).collect::<Vec<_>>().join(" AND ")
}

fn conversational_catalog_words<'a>(words: &[&'a str]) -> Option<Vec<&'a str>> {
    if !(5..=64).contains(&words.len()) {
        return None;
    }
    const FILLER: &[&str] = &[
        "a", "an", "are", "do", "does", "has", "have", "how", "i", "in", "is",
        "it", "my", "of", "on", "the", "to", "was", "were", "you", "your",
    ];
    let mut meaningful = Vec::<&str>::new();
    let mut removed = 0;
    for &word in words {
        // Do not interpret negative descriptions, constraints, platforms or versions.
        if ["no", "not", "never", "without"].iter().any(|v| word.eq_ignore_ascii_case(v)) {
            return None;
        }
        if FILLER.iter().any(|v| word.eq_ignore_ascii_case(v)) {
            removed += 1;
        } else if !meaningful.iter().any(|v| word.eq_ignore_ascii_case(v)) {
            meaningful.push(word);
        }
    }
    (removed >= 2 && meaningful.len() >= 3).then_some(meaningful)
}

fn catalog_platform_words<'a>(tokens: &[&'a str], terms: &[&'a str]) -> Option<(String, Vec<&'a str>)> {
    let mut pairs = tokens.windows(2).filter(|pair|
        pair[0].bytes().all(|b| b.is_ascii_alphabetic()) &&
        (1..=4).contains(&pair[1].len()) && pair[1].bytes().all(|b| b.is_ascii_digit()));
    let pair = pairs.next()?;
    if pairs.next().is_some() || tokens.iter().filter(|word| word.bytes().all(|b| b.is_ascii_digit())).count() != 1 {
        return None;
    }
    // Keep the platform name in FTS. Match its complete version separately,
    // as an exact reviewed payload key rather than a generic numeric prefix.
    let remaining = terms.iter().copied().filter(|word| *word != pair[1]).collect::<Vec<_>>();
    (remaining.len() >= 3).then(|| (format!("{} {}", pair[0], pair[1]), remaining))
}

pub fn catalog(c: &Connection, q: &str) -> Result<Value> {
    anyhow::ensure!(q.len() < 4096, "Search is limited to 4095 bytes");
    let tokens = q.split(|v: char| !v.is_alphanumeric())
        .filter(|s| !s.is_empty()).collect::<Vec<_>>();
    let words = prefix_catalog_words(&tokens);
    if words.is_empty() && !q.trim().is_empty() {
        return Ok(json!([]));
    }
    let exact = catalog_rows(c, &words, None)?;
    // Exact matches, order and empty-list behavior always win. A bounded prose
    // fallback removes grammar only, never guesses synonyms or weakens AND.
    if exact.is_empty() {
        if let Some(terms) = conversational_catalog_words(&tokens) {
            let prose = catalog_rows(c, &prefix_catalog_words(&terms), None)?;
            if prose.is_empty() {
                if let Some((platform, remaining)) = catalog_platform_words(&tokens, &terms) {
                    return Ok(json!(catalog_rows(c, &prefix_catalog_words(&remaining), Some(&platform))?));
                }
            }
            return Ok(json!(prose));
        }
    }
    Ok(json!(exact))
}

fn catalog_rows(c: &Connection, words: &str, platform: Option<&str>) -> Result<Vec<Value>> {
    let all = words.is_empty();
    let mut s=c.prepare(if platform.is_some() {
        "SELECT kind,records.id,records.title,summary,category FROM search JOIN records ON records.rowid=search.rowid WHERE search MATCH ?1 AND kind='job' AND EXISTS (SELECT 1 FROM json_each(records.payload, '$.platformCompatibility') AS platform WHERE platform.key = ?2 COLLATE NOCASE AND platform.type = 'text') ORDER BY bm25(search,8,5,1),records.title COLLATE NOCASE,kind,records.id"
    } else if all {"SELECT kind,id,title,summary,category FROM records ORDER BY title COLLATE NOCASE,id"}else{"SELECT kind,records.id,records.title,summary,category FROM search JOIN records ON records.rowid=search.rowid WHERE search MATCH ?1 ORDER BY bm25(search,8,5,1),records.title COLLATE NOCASE,kind,records.id"})?;
    let mut rs = if let Some(platform) = platform {
        s.query([words, platform])?
    } else if all {
        s.query([])?
    } else {
        s.query([words])?
    };
    let mut res = Vec::new();
    while let Some(row) = rs.next()? {
        res.push(json!({"kind":row.get::<_,String>(0)?,"id":row.get::<_,String>(1)?,"title":row.get::<_,String>(2)?,"summary":row.get::<_,String>(3)?,"category":row.get::<_,String>(4)?}));
    }
    Ok(res)
}
pub(crate) fn playbook_title(id: &str) -> Result<String> {
    serde_json::from_str::<Vec<Value>>(JOBS)?
        .into_iter()
        .find(|entry| entry["id"].as_str() == Some(id))
        .and_then(|entry| entry["title"].as_str().map(str::to_owned))
        .context("The chosen local playbook no longer exists")
}

pub fn record(c: &Connection, kind: &str, id: &str) -> Result<Value> {
    let payload: String = c
        .query_row(
            "SELECT payload FROM records WHERE kind=? AND id=?",
            params![kind, id],
            |r| r.get(0),
        )
        .context("Unknown record")?;
    Ok(serde_json::from_str(&payload)?)
}
pub fn now() -> String {
    time::OffsetDateTime::now_utc()
        .replace_nanosecond(0)
        .expect("zero nanoseconds are valid")
        .format(&time::format_description::well_known::Rfc3339)
        .expect("system time is representable as an RFC 3339 timestamp")
}
pub fn event(c: &Connection, op: &str, state: &str) -> Result<()> {
    c.execute(
        "INSERT INTO events(at,operation,state) VALUES(?,?,?)",
        params![now(), op, state],
    )?;
    Ok(())
}
pub fn history(c: &Connection) -> Result<Value> {
    let mut s =
        c.prepare("SELECT seq,at,operation,state FROM events ORDER BY seq DESC LIMIT 500")?;
    let rows=s.query_map([],|r|Ok(json!({"sequence":r.get::<_,i64>(0)?,"observedAt":r.get::<_,String>(1)?,"operation":r.get::<_,String>(2)?,"state":r.get::<_,String>(3)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(json!(rows))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog_only_broadens_a_missed_sentence_by_removing_grammar() -> Result<()> {
        let mut c = Connection::open_in_memory()?;
        prepare(&mut c)?;
        for q in [
            "print queue",
            "print job stuck in queue",
            "Defender Offline",
            "BitLocker recovery key",
            "printer",
            "",
        ] {
            let tokens = q.split(|v: char| !v.is_alphanumeric())
                .filter(|s| !s.is_empty()).collect::<Vec<_>>();
            assert_eq!(catalog(&c, q)?, json!(catalog_rows(&c, &prefix_catalog_words(&tokens), None)?), "{q}");
        }
        for q in [
            "My print job is stuck in the print queue on Windows 11",
            "I have a print job stuck in the queue on Windows 11",
            "I have a print job stuck in the queue on Windows 10",
            "On Windows 10, the print job is stuck in my queue",
            "My printer queue is stuck",
        ] {
            let tokens = q.split(|v: char| !v.is_alphanumeric())
                .filter(|s| !s.is_empty()).collect::<Vec<_>>();
            assert!(catalog_rows(&c, &prefix_catalog_words(&tokens), None)?.is_empty(), "{q}");
            let results = catalog(&c, q)?;
            let jobs = results.as_array().unwrap().iter().filter(|row| row["kind"] == "job")
                .map(|row| row["id"].as_str().unwrap()).collect::<Vec<_>>();
            assert_eq!(jobs, ["printer-repair"], "{q}");
            assert_eq!(results[0]["id"], "printer-repair", "{q}");
        }
        for q in [
            "a printer is",
            "my printer is not stuck in the print queue",
            "My print job is stuck in the print queue on Windows 999",
            "My print job is stuck in the print queue on Windows 100",
            "My print job is stuck in the print queue on Windows 10 build 999",
            "My print job is stuck in the print queue with orbitaldinosaur",
        ] {
            let tokens = q.split(|v: char| !v.is_alphanumeric())
                .filter(|s| !s.is_empty()).collect::<Vec<_>>();
            assert_eq!(catalog(&c, q)?, json!(catalog_rows(&c, &prefix_catalog_words(&tokens), None)?), "{q}");
        }
        let doc = record(&c, "job", "printer-repair")?;
        assert!(doc["sources"].as_array().unwrap().iter().any(|v| v["url"] ==
            "https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows"));
        Ok(())
    }

    #[test]
    fn ingestion_is_idempotent_and_complete() -> Result<()> {
        let mut c = Connection::open_in_memory()?;
        prepare(&mut c)?;
        prepare(&mut c)?;
        let n: usize = serde_json::from_str::<Vec<Value>>(TOOLS)?.len()
            + serde_json::from_str::<Vec<Value>>(JOBS)?.len()
            + serde_json::from_str::<Value>(METHODS)?["methods"]
                .as_array()
                .unwrap()
                .len();
        assert_eq!(catalog(&c, "")?.as_array().unwrap().len(), n);
        assert_eq!(
            catalog(&c, "Defender Offline")?[0]["id"],
            "defender-offline"
        );
        assert_eq!(record(&c, "job", "intake-triage")?["id"], "intake-triage");
        assert_eq!(catalog(&c, "---")?, json!([]));
        Ok(())
    }
}

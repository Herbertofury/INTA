use anyhow::{Context, Result, bail, ensure};
use rusqlite::{Connection, OpenFlags, TransactionBehavior, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    path::{Component, Path, PathBuf},
    time::Duration,
};

const TOOLS: &str = include_str!(concat!(env!("OUT_DIR"), "/tools.json"));
const JOBS: &str = include_str!("../../../../../data/jobs.json");
const METHODS: &str = include_str!("../../../../../data/methods.json");

const DATABASE: &str = "technician.sqlite3";

fn state_metadata(path: &Path) -> Result<Option<fs::Metadata>> {
    let entry = match fs::symlink_metadata(path) {
        Ok(entry) => entry,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.into()),
    };
    #[cfg(windows)]
    let redirected = {
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        entry.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    };
    #[cfg(not(windows))]
    let redirected = entry.file_type().is_symlink();
    ensure!(!redirected, "Redirected INTA state is not supported");
    Ok(Some(entry))
}

fn portable(home: &Path) -> Result<bool> {
    let Some(marker) = state_metadata(&home.join("inta-portable.marker"))? else {
        return Ok(false);
    };
    ensure!(marker.is_file(), "Invalid INTA portable marker");
    Ok(true)
}

fn resolve_state(
    base: &Path,
    configured: Option<PathBuf>,
    local: Option<PathBuf>,
) -> Result<PathBuf> {
    // Match the launcher and Workbench when the packaged core is started
    // directly. Never read, copy or merge another installation's cases.
    let dir = if let Some(path) = configured {
        path
    } else if let Some(home) = base.parent()
        && base
            .file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case("base"))
        && portable(home)?
    {
        home.join("state")
    } else if portable(base)? {
        base.join("state")
    } else {
        local
            .context("Set INTA_DATA_DIR for this environment")?
            .join("INTA")
            .join("state")
    };
    ensure!(
        dir.is_absolute() && !dir.components().any(|p| p == Component::ParentDir),
        "INTA_DATA_DIR must be an absolute, normalized directory"
    );
    #[cfg(windows)]
    {
        use std::path::Prefix;
        ensure!(
            matches!(dir.components().next(), Some(Component::Prefix(p))
                if matches!(p.kind(), Prefix::Disk(_) | Prefix::UNC(_, _)))
                && !dir
                    .components()
                    .skip(1)
                    .any(|p| p.as_os_str().to_string_lossy().contains(':')),
            "INTA state requires a regular directory path"
        );
    }

    // Check existing ancestors *before* creating any directory. This also
    // covers a missing descendant of a different verified revision.
    for parent in dir.ancestors().collect::<Vec<_>>().into_iter().rev() {
        if let Some(entry) = state_metadata(parent)? {
            ensure!(entry.is_dir(), "Expected an INTA state directory");
            ensure!(
                !(parent.join("manifest.json").try_exists()?
                    && parent.join("manifest.p7s").try_exists()?),
                "INTA state must be outside the signed application payload"
            );
        }
    }
    if let Some(db) = state_metadata(&dir.join(DATABASE))? {
        ensure!(db.is_file(), "Expected a regular INTA database file");
    }
    Ok(dir)
}

pub fn data_dir() -> Result<PathBuf> {
    let exe = env::current_exe()?;
    resolve_state(
        exe.parent().context("Application directory missing")?,
        env::var_os("INTA_DATA_DIR").map(PathBuf::from),
        env::var_os("LOCALAPPDATA").map(PathBuf::from),
    )
}

pub fn open() -> Result<Connection> {
    let dir = data_dir()?;
    fs::create_dir_all(&dir)?;
    let mut c = Connection::open_with_flags(
        dir.join(DATABASE),
        OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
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
pub fn catalog(c: &Connection, q: &str) -> Result<Value> {
    anyhow::ensure!(q.len() < 4096, "Search is limited to 4095 bytes");
    let words = q
        .split(|v: char| !v.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .map(|s| format!("\"{s}\"*"))
        .collect::<Vec<_>>()
        .join(" AND ");
    if words.is_empty() && !q.trim().is_empty() {
        return Ok(json!([]));
    }
    let all = words.is_empty();
    let mut s=c.prepare(if all {"SELECT kind,id,title,summary,category FROM records ORDER BY title COLLATE NOCASE,id"}else{"SELECT kind,records.id,records.title,summary,category FROM search JOIN records ON records.rowid=search.rowid WHERE search MATCH ?1 ORDER BY bm25(search,8,5,1),records.title COLLATE NOCASE,kind,records.id"})?;
    let mut rs = if all { s.query([])? } else { s.query([words])? };
    let mut res = Vec::new();
    while let Some(row) = rs.next()? {
        res.push(json!({"kind":row.get::<_,String>(0)?,"id":row.get::<_,String>(1)?,"title":row.get::<_,String>(2)?,"summary":row.get::<_,String>(3)?,"category":row.get::<_,String>(4)?}));
    }
    Ok(json!(res))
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
    fn portable_case_state_is_separate_from_profiles_and_other_packages() -> Result<()> {
        let root = tempfile::tempdir()?;
        let local = root.path().join("installed profile");
        let expected = local.join("INTA/state");
        for name in ["portable A", "portable B"] {
            let home = root.path().join(name);
            let base = home.join("base");
            fs::create_dir_all(&base)?;
            assert_eq!(resolve_state(&base, None, Some(local.clone()))?, expected);
            fs::write(home.join("inta-portable.marker"), "")?;
            assert_eq!(
                resolve_state(&base, None, Some(local.clone()))?,
                home.join("state")
            );
            assert_eq!(resolve_state(&base, None, None)?, home.join("state"));
            assert_eq!(resolve_state(&home, None, None)?, home.join("state"));
            let custom = home.join("base-sibling/state");
            assert_eq!(resolve_state(&base, Some(custom.clone()), None)?, custom);
            assert!(!home.join("state").exists() && !custom.exists());
        }
        assert!(!local.exists());
        Ok(())
    }

    #[test]
    fn invalid_override_never_creates_or_redirects_case_state() -> Result<()> {
        let root = tempfile::tempdir()?;
        let base = root.path().join("base");
        let revision = root.path().join("another revision");
        let fallback = root.path().join("installed");
        for payload in [&base, &revision] {
            fs::create_dir(payload)?;
            fs::write(payload.join("manifest.json"), "{}")?;
            fs::write(payload.join("manifest.p7s"), "fixture")?;
        }
        let reject =
            |path| assert!(resolve_state(&base, Some(path), Some(fallback.clone())).is_err());
        reject(PathBuf::from("relative"));
        reject(PathBuf::new());
        reject(base.clone());
        reject(base.join("nested/state"));
        reject(revision.join("state"));
        reject(root.path().join("missing/../base/state"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            let redirect = root.path().join("alias");
            symlink(&base, &redirect)?;
            reject(redirect.join("missing"));
            let state = root.path().join("state");
            fs::create_dir(&state)?;
            symlink(revision.join("manifest.json"), state.join(DATABASE))?;
            reject(state);
        }
        assert!(
            !fallback.exists() && !base.join("nested").exists() && !revision.join("state").exists()
        );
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

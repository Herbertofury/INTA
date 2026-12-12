//! Explicit local Desktop drafts. Never a scenario run, phone import, timer, or invoice.
use anyhow::{Context, Result, bail, ensure};
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    fs,
    io::{self, Read},
    path::Path,
    time::Duration,
};
use uuid::Uuid;

const MAX_REQUEST: u64 = 32_768;
const SCHEMA: &str = "CREATE TABLE IF NOT EXISTS saved_jobs (
    id TEXT PRIMARY KEY NOT NULL,
    playbook_id TEXT NOT NULL,
    playbook_title TEXT NOT NULL,
    title TEXT NOT NULL,
    notes TEXT NOT NULL,
    saved_at TEXT NOT NULL
)";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SaveRequest {
    playbook_id: String,
    title: String,
    notes: String,
}

pub fn command(args: &[String]) -> Result<Value> {
    let args = args.iter().map(String::as_str).collect::<Vec<_>>();
    let path = crate::db::data_dir()?.join("technician.sqlite3");
    match args.as_slice() {
        ["list"] => list(&path),
        ["show", id] => show(&path, id),
        ["create", "--approve"] => {
            let mut bytes = Vec::new();
            io::stdin()
                .lock()
                .take(MAX_REQUEST + 1)
                .read_to_end(&mut bytes)?;
            ensure!(
                (bytes.len() as u64) <= MAX_REQUEST,
                "Saved job text exceeds the request limit"
            );
            let request = serde_json::from_slice(&bytes).map_err(|_| {
                anyhow::anyhow!(
                    "Supply only an explicitly chosen playbook ID, job title, and notes as JSON"
                )
            })?;
            create(&path, request)
        }
        _ => bail!("Use saved-jobs list, show ID, or create --approve with JSON on stdin"),
    }
}

fn already_present(path: &Path) -> Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(info) => {
            ensure!(
                info.is_file() && !info.file_type().is_symlink(),
                "The saved job database is not a regular local file"
            );
            #[cfg(windows)]
            {
                use std::os::windows::fs::MetadataExt;
                ensure!(
                    info.file_attributes() & 0x400 == 0,
                    "A redirected saved job database is not supported"
                );
            }
            Ok(true)
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e).context("The local saved job database could not be inspected"),
    }
}

fn connect(path: &Path, write: bool) -> Result<Option<Connection>> {
    let prior = already_present(path)?;
    if !prior && !write {
        return Ok(None);
    }
    if write {
        fs::create_dir_all(path.parent().context("Missing saved job state folder")?)?;
    }
    let flags = if write {
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE
    } else {
        OpenFlags::SQLITE_OPEN_READ_ONLY
    };
    let c = Connection::open_with_flags(path, flags | OpenFlags::SQLITE_OPEN_NOFOLLOW)
        .context("The local saved job database could not be opened")?;
    c.busy_timeout(Duration::from_secs(5))?;
    let state_version: i64 = c.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    ensure!(
        state_version <= 1,
        "This database requires a newer INTA build"
    );
    Ok(Some(c))
}

fn present(c: &Connection) -> Result<bool> {
    Ok(c.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='saved_jobs')",
        [],
        |row| row.get(0),
    )?)
}

fn list(path: &Path) -> Result<Value> {
    let Some(c) = connect(path, false)? else {
        return Ok(json!([]));
    };
    if !present(&c)? {
        return Ok(json!([]));
    }
    let mut sql = c.prepare(
        "SELECT id,playbook_id,playbook_title,title,saved_at FROM saved_jobs
         ORDER BY saved_at DESC, id ASC",
    )?;
    let rows = sql
        .query_map([], |row| {
            Ok(
                json!({"id": row.get::<_, String>(0)?, "playbook_id": row.get::<_, String>(1)?,
                  "playbook_title": row.get::<_, String>(2)?, "title": row.get::<_, String>(3)?,
                  "saved_at": row.get::<_, String>(4)?}),
            )
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(json!(rows))
}

fn show(path: &Path, id: &str) -> Result<Value> {
    ensure!(
        Uuid::parse_str(id)
            .map(|v| v.to_string() == id)
            .unwrap_or(false),
        "Invalid saved job identifier"
    );
    let Some(c) = connect(path, false)? else {
        bail!("Saved job was not found")
    };
    ensure!(present(&c)?, "Saved job was not found");
    c.query_row(
        "SELECT playbook_id,playbook_title,title,notes,saved_at FROM saved_jobs WHERE id=?1",
        [id],
        |r| {
            Ok(json!({"id": id, "playbook_id": r.get::<_,String>(0)?,
                     "playbook_title": r.get::<_,String>(1)?, "title": r.get::<_,String>(2)?,
                     "notes": r.get::<_,String>(3)?, "saved_at": r.get::<_,String>(4)?,
                     "status": "saved-local-draft"}))
        },
    )
    .optional()?
    .context("Saved job was not found")
}

fn create(path: &Path, request: SaveRequest) -> Result<Value> {
    let title = request.title.trim();
    ensure!(
        (1..=120).contains(&title.chars().count()) && !title.chars().any(char::is_control),
        "Use a single-line job title of 1 to 120 characters"
    );
    ensure!(
        request.notes.chars().count() <= 4_000
            && !request
                .notes
                .chars()
                .any(|ch| ch.is_control() && !matches!(ch, '\n' | '\r' | '\t')),
        "Use plain-text notes up to 4,000 characters"
    );
    let playbook_title = crate::db::playbook_title(&request.playbook_id)?;
    let id = Uuid::new_v4().to_string();
    let time = crate::db::now();
    let mut c = connect(path, true)?.context("The saved job database is unavailable")?;
    {
        let tx = c.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(SCHEMA)?;
        tx.execute(
            "INSERT INTO saved_jobs(id,playbook_id,playbook_title,title,notes,saved_at)
             VALUES(?1,?2,?3,?4,?5,?6)",
            params![
                id,
                request.playbook_id,
                playbook_title,
                title,
                request.notes,
                time
            ],
        )?;
        tx.commit()?;
    }
    Ok(json!({"id": id, "status": "saved-local-draft"}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn real_table_reopens_saved_job_in_a_new_connection_without_timer_or_invoice() -> Result<()> {
        let isolated = tempfile::tempdir()?;
        let db = isolated.path().join("technician.sqlite3");
        assert_eq!(list(&db)?, json!([]));
        assert!(
            !db.exists(),
            "viewing an empty store must not create or reseed it"
        );
        ensure!(serde_json::from_str::<SaveRequest>(
            r#"{"playbook_id":"printer-repair","title":"fixture","notes":"","invoice":"overwrite"}"#
        ).is_err(), "phone/billing metadata was consumed");
        let written = create(
            &db,
            SaveRequest {
                playbook_id: "printer-repair".into(),
                title: "Authored café printer".into(),
                notes: "Keep the established queue.\nNo timer started.".into(),
            },
        )?;
        let id = written["id"].as_str().unwrap();
        {
            let c = connect(&db, true)?.unwrap();
            c.execute_batch(
                "CREATE TABLE runs (id TEXT, created TEXT);
            INSERT INTO runs VALUES('authored-scenario', '2000-01-01T00:00:00Z');
            DELETE FROM runs WHERE created < strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days');",
            )?;
        }
        let index = list(&db)?;
        assert_eq!(index[0]["id"], id);
        assert!(index[0].get("notes").is_none());
        let v = show(&db, id)?;
        assert_eq!(v["title"], "Authored café printer");
        assert_eq!(v["notes"], "Keep the established queue.\nNo timer started.");
        assert_eq!(v["playbook_id"], "printer-repair");
        assert_eq!(v["status"], "saved-local-draft");
        assert!(v.get("timer").is_none() && v.get("invoice").is_none());
        assert!(show(&db, "00000000-0000-0000-0000-000000000000").is_err());
        let invalid_path = isolated.path().join("damaged.sqlite3");
        let damaged = b"authored invalid file should survive read refusal";
        fs::write(&invalid_path, damaged)?;
        assert!(list(&invalid_path).is_err());
        assert_eq!(fs::read(&invalid_path)?, damaged);
        Ok(())
    }
}

use crate::{db, inspect};
use anyhow::{Context, Result, ensure};
use rusqlite::{Connection, Transaction, params};
use serde_json::{Value, json};
use std::fs::OpenOptions;
use uuid::Uuid;

const SCENARIOS: &[(&str, &[&str])] = &[
    ("intake-triage", &["overview", "storage"]),
    ("new-pc", &["overview", "storage", "security", "network"]),
    (
        "slow-pc",
        &["overview", "performance", "storage", "startup"],
    ),
    ("hardware-bsod", &["overview", "drivers", "events"]),
    ("network-dns", &["network"]),
    ("windows-update", &["updates", "storage", "events"]),
    (
        "preventive-maintenance",
        &["overview", "storage", "security", "startup"],
    ),
    ("malware-removal", &["security", "startup"]),
    (
        "windows-repair",
        &["overview", "storage", "events", "drivers"],
    ),
    ("failing-drive", &["storage"]),
    ("backup-restore", &["storage", "recovery"]),
    ("boot-recovery", &["recovery", "disks", "events"]),
    ("boot-usb", &["recovery", "disks"]),
    ("disk-migration", &["disks", "storage", "recovery"]),
    ("outage-recovery", &["power", "disks", "events"]),
    ("printer-repair", &["printing", "drivers"]),
    ("ad-trust", &["directory", "network"]),
    ("outlook-email", &["network", "applications"]),
    ("remote-support", &["network", "security"]),
    ("ransomware-response", &["security", "events", "recovery"]),
    ("client-handoff", &["overview", "storage", "updates"]),
    ("ai-triage", &["models", "overview"]),
];
fn stages(id: &str) -> Result<&'static [&'static str]> {
    SCENARIOS
        .iter()
        .find(|p| p.0 == id)
        .map(|p| p.1)
        .context("Unknown inspection scenario")
}
pub fn preview(c: &Connection, id: &str) -> Result<Value> {
    let guide = db::record(c, "job", id)?;
    Ok(
        json!({"id":id,"title":guide["title"],"stages":stages(id)?,"mode":"inspect-only","effects":"Read local Windows providers. Save stage progress for 30 days. Raw observations are returned to the caller.","stopIf":guide["stopIf"],"verify":guide["verify"]}),
    )
}
pub fn list(c: &Connection) -> Result<Value> {
    Ok(Value::Array(
        SCENARIOS
            .iter()
            .map(|(id, _)| preview(c, id))
            .collect::<Result<_>>()?,
    ))
}
pub fn run(c: &Connection, id: &str, skip: &[String], resume: Option<&str>) -> Result<Value> {
    let run_id = if let Some(id) = resume {
        Uuid::parse_str(id)?.to_string()
    } else {
        Uuid::new_v4().to_string()
    };
    let gates = stages(id)?;
    for s in skip {
        ensure!(
            gates.contains(&s.as_str()),
            "Unknown stage for this scenario"
        )
    }
    let lock = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(db::data_dir()?.join("scenario.lock"))?;
    lock.try_lock().context("Another scenario is running")?;
    advance(c, id, &run_id, gates, skip, resume.is_some(), inspect::run)
}

type Progress = serde_json::Map<String, Value>;

fn settled(progress: &Progress, stage: &str) -> bool {
    matches!(
        progress.get(stage).and_then(Value::as_str),
        Some("complete" | "skipped")
    )
}

fn record(
    tx: &Transaction<'_>,
    id: &str,
    run_id: &str,
    progress: &mut Progress,
    stage: &str,
    status: &str,
) -> Result<()> {
    progress.insert(stage.to_string(), json!(status));
    tx.execute(
        "UPDATE runs SET steps=? WHERE id=?",
        params![serde_json::to_string(progress)?, run_id],
    )?;
    db::event(tx, &format!("scenario/{id}/{stage}"), status)
}

fn advance(
    c: &Connection,
    id: &str,
    run_id: &str,
    gates: &[&str],
    skip: &[String],
    resuming: bool,
    mut inspect_stage: impl FnMut(&str) -> Result<Value>,
) -> Result<Value> {
    let plan = serde_json::to_string(gates)?;
    let tx = c.unchecked_transaction()?;
    let mut completed: Progress = if resuming {
        let text: String = tx
            .query_row(
                "SELECT steps FROM runs JOIN run_plans USING(id) WHERE id=? AND scenario=? AND run_plans.stages=?",
                params![run_id, id, plan],
                |r| r.get(0),
            )
            .context("Checkpoint unavailable for this scenario version. Start a new run.")?;
        serde_json::from_str(&text)?
    } else {
        tx.execute(
            "INSERT INTO runs VALUES(?,?,?,'{}')",
            params![run_id, id, db::now()],
        )?;
        tx.execute("INSERT INTO run_plans VALUES(?,?)", params![run_id, plan])?;
        Progress::new()
    };
    // Exclusions are part of the user's plan, not an outcome to discover when
    // we reach that stage. Commit them and their audit records together before
    // any provider can fail or be interrupted. Never change a settled result.
    for &stage in gates {
        if skip.iter().any(|s| s == stage) && !settled(&completed, stage) {
            record(&tx, id, run_id, &mut completed, stage, "skipped")?;
        }
    }
    tx.commit()?;

    let mut observations = vec![];
    let mut stopped = false;
    for &stage in gates {
        if settled(&completed, stage) {
            continue;
        }
        let status = match inspect_stage(stage) {
            Ok(value) => {
                observations.push(value);
                "complete"
            }
            Err(e) => {
                observations.push(json!({"kind":stage,"error":e.to_string()}));
                stopped = true;
                "failed"
            }
        };
        let tx = c.unchecked_transaction()?;
        record(&tx, id, run_id, &mut completed, stage, status)?;
        tx.commit()?;
        if stopped {
            break;
        }
    }
    Ok(
        json!({"schemaVersion":1,"id":id,"runId":run_id,"mode":"inspect-only","status":if stopped{"stopped"}else{"complete"},"stages":completed,"observations":observations}),
    )
}
#[test]
fn checkpoint_plan_match_requires_the_saved_revision_without_exposing_it() -> Result<()> {
    let c = Connection::open_in_memory()?;
    c.execute_batch(
        "CREATE TABLE runs(id TEXT PRIMARY KEY,scenario TEXT,created TEXT,steps TEXT);
         CREATE TABLE run_plans(id TEXT PRIMARY KEY,stages TEXT);",
    )?;
    let name = "printer-repair";
    let plan = serde_json::to_string(stages(name)?)?;
    let mut previous = Vec::new();
    let mut matches = Vec::new();
    for (n, scenario, saved, ok) in [
        (1, name, Some(plan.as_str()), true),
        (2, name, Some(plan.as_str()), true),
        (3, name, None, false),
        (4, name, Some(r#"["drivers","printing"]"#), false),
        (5, name, Some(r#"["printing","drivers","retired"]"#), false),
        (6, "retired", Some(plan.as_str()), false),
        (7, name, Some("not a plan"), false),
        (0, name, Some(plan.as_str()), false),
    ] {
        let run = if n == 0 {
            "invalid".to_owned()
        } else {
            Uuid::from_u128(n).to_string()
        };
        let progress = if n == 1 {
            json!({"printing":"complete","drivers":"skipped"})
        } else {
            json!({"printing":"failed","drivers":"skipped"})
        };
        c.execute(
            "INSERT INTO runs VALUES(?,?,'fixture',?)",
            params![run, scenario, progress.to_string()],
        )?;
        if let Some(text) = saved {
            c.execute("INSERT INTO run_plans VALUES(?,?)", params![run, text])?;
        }
        previous
            .push(json!({"runId":run,"scenario":scenario,"created":"fixture","stages":progress}));
        matches.push(ok);
    }
    c.execute_batch("PRAGMA query_only = ON;")?;
    let mut rows = checkpoints(&c)?;
    for row in rows.as_array_mut().unwrap() {
        assert_eq!(
            row.as_object_mut().unwrap().remove("planMatches"),
            Some(json!(matches.pop().unwrap()))
        );
        assert_eq!(*row, previous.pop().unwrap());
    }
    assert!(previous.is_empty());
    Ok(())
}

pub fn checkpoints(c: &Connection) -> Result<Value> {
    let mut s = c.prepare(
        "SELECT r.id,r.scenario,r.created,r.steps,p.stages FROM runs AS r
         LEFT JOIN run_plans AS p ON p.id=r.id
         ORDER BY r.created DESC,r.rowid DESC LIMIT 100",
    )?;
    let mut rs = s.query([])?;
    let mut items = vec![];
    while let Some(r) = rs.next()? {
        let run: String = r.get(0)?;
        let scenario: String = r.get(1)?;
        let saved: Option<String> = r.get(4)?;
        // Match the canonical ID and exact serialized plan required by resume.
        // Keep older or unmatched history visible without returning stored plans.
        let plan_matches = match (Uuid::parse_str(&run), stages(&scenario), saved) {
            (Ok(id), Ok(plan), Some(text)) => {
                id.to_string() == run && serde_json::to_string(plan)? == text
            }
            _ => false,
        };
        items.push(json!({
            "runId":run, "scenario":scenario, "created":r.get::<_,String>(2)?,
            "stages":serde_json::from_str::<Value>(&r.get::<_,String>(3)?)?,
            "planMatches":plan_matches
        }));
    }
    Ok(json!(items))
}

#[cfg(test)]
#[path = "scenario_tests.rs"]
mod tests;

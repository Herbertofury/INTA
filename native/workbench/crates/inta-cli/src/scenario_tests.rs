use super::*;

fn fixture() -> Result<Connection> {
    let db = Connection::open_in_memory()?;
    db.execute_batch(
        "CREATE TABLE runs(id TEXT PRIMARY KEY,scenario TEXT,created TEXT,steps TEXT);
         CREATE TABLE run_plans(id TEXT PRIMARY KEY,stages TEXT);
         CREATE TABLE events(seq INTEGER PRIMARY KEY,at TEXT,operation TEXT,state TEXT);",
    )?;
    Ok(db)
}

#[test]
fn later_exclusions_survive_failure_and_plain_resume() -> Result<()> {
    let c = fixture()?;
    let id = "printer-repair";
    let gates = stages(id)?;
    let skips = ["drivers".into(), "drivers".into()];
    let stopped = advance(&c, id, "r", gates, &skips, false, |stage| {
        assert_eq!(stage, "printing");
        assert!(c.is_autocommit());
        assert_eq!(checkpoints(&c)?[0]["stages"], json!({"drivers":"skipped"}));
        anyhow::bail!("fixture provider unavailable")
    })?;
    assert_eq!(stopped["status"], "stopped");
    assert_eq!(
        stopped["stages"],
        json!({"printing":"failed","drivers":"skipped"})
    );

    let resumed = advance(&c, id, "r", gates, &[], true, |stage| {
        assert_eq!(stage, "printing");
        Ok(json!({"kind":stage}))
    })?;
    assert_eq!(resumed["status"], "complete");
    assert_eq!(resumed["observations"], json!([{"kind":"printing"}]));
    let repeated = advance(&c, id, "r", gates, &["printing".into()], true, |_| {
        panic!("a completed or excluded provider was dispatched")
    })?;
    assert_eq!(
        repeated["stages"],
        json!({"printing":"complete","drivers":"skipped"})
    );
    let audit = db::history(&c)?;
    assert_eq!(audit.as_array().unwrap().len(), 3);
    assert_eq!(audit[2]["operation"], "scenario/printer-repair/drivers");
    assert_eq!(audit[2]["state"], "skipped");
    assert_eq!(audit[1]["state"], "failed");
    assert_eq!(audit[0]["state"], "complete");
    Ok(())
}

#[test]
fn extra_exclusions_on_legacy_resume_are_durable_before_retry() -> Result<()> {
    let c = fixture()?;
    let id = "slow-pc";
    let gates = stages(id)?;
    let saved = json!({"overview":"complete","performance":"failed"});
    c.execute(
        "INSERT INTO runs VALUES('old',?,'fixture',?)",
        params![id, saved.to_string()],
    )?;
    c.execute(
        "INSERT INTO run_plans VALUES('old',?)",
        [serde_json::to_string(gates)?],
    )?;
    assert_eq!(checkpoints(&c)?[0]["stages"], saved);
    let skipped = ["overview".into(), "startup".into()];
    let stopped = advance(&c, id, "old", gates, &skipped, true, |stage| {
        assert_eq!(stage, "performance");
        anyhow::bail!("still unavailable")
    })?;
    assert_eq!(
        stopped["stages"],
        json!({"overview":"complete","performance":"failed","startup":"skipped"})
    );

    let mut calls = vec![];
    let resumed = advance(&c, id, "old", gates, &[], true, |stage| {
        calls.push(stage.to_owned());
        Ok(json!({"kind":stage}))
    })?;
    assert_eq!(calls, ["performance", "storage"]);
    assert_eq!(resumed["stages"]["startup"], "skipped");
    let audit = db::history(&c)?;
    assert_eq!(audit.as_array().unwrap().len(), 4);
    assert_eq!(audit[3]["operation"], "scenario/slow-pc/startup");
    assert_eq!(audit[3]["state"], "skipped");
    Ok(())
}

#[test]
fn failed_audit_cannot_publish_a_partially_excluded_plan() -> Result<()> {
    let c = fixture()?;
    c.execute_batch(
        "CREATE TRIGGER fail_fixture_event BEFORE INSERT ON events
         WHEN NEW.operation='scenario/slow-pc/startup'
         BEGIN SELECT RAISE(ABORT, 'fixture audit unavailable'); END;",
    )?;
    let id = "slow-pc";
    let result = advance(
        &c,
        id,
        "r",
        stages(id)?,
        &["storage".into(), "startup".into()],
        false,
        |_| panic!("provider called before exclusions committed"),
    );
    assert!(result.is_err());
    assert_eq!(checkpoints(&c)?, json!([]));
    assert_eq!(db::history(&c)?, json!([]));
    assert_eq!(
        c.query_row("SELECT count(*) FROM run_plans", [], |row| row
            .get::<_, i64>(0))?,
        0
    );
    Ok(())
}

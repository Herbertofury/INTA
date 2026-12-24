use super::*;
use rusqlite::params;
use std::path::Path;

struct Profile {
    id: &'static str,
    name: &'static str,
    settings: &'static [&'static str],
}
const PROFILES: &[Profile] = &[
    Profile {
        id: "file-inspection",
        name: "File inspection",
        settings: &[
            "explorer-file-extensions",
            "explorer-hidden-files",
            "explorer-type-overlay",
        ],
    },
    Profile {
        id: "folder-details",
        name: "Folder details",
        settings: &[
            "explorer-status-bar",
            "explorer-info-tips",
            "explorer-type-overlay",
        ],
    },
];
const SCHEMA: &str = "CREATE TABLE IF NOT EXISTS tweak_profiles(id TEXT PRIMARY KEY, phase TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tweak_profile_items(setting TEXT PRIMARY KEY, profile TEXT NOT NULL, original TEXT NOT NULL);";
pub fn list() -> Value {
    json!(
        PROFILES
            .iter()
            .map(|p| json!({"id":p.id,"name":p.name,"settings":p.settings}))
            .collect::<Vec<_>>()
    )
}
fn initialized(c: &Connection) -> Result<bool> {
    Ok(c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='tweak_profile_items')",[],|r|r.get(0))?)
}
pub(super) fn owner(c: &Connection, setting: &str) -> Result<Option<String>> {
    if !initialized(c)? {
        return Ok(None);
    }
    Ok(c.query_row(
        "SELECT profile FROM tweak_profile_items WHERE setting=?",
        [setting],
        |r| r.get(0),
    )
    .optional()?)
}
fn phase(c: &Connection, id: &str) -> Result<Option<String>> {
    if !initialized(c)? {
        return Ok(None);
    }
    Ok(
        c.query_row("SELECT phase FROM tweak_profiles WHERE id=?", [id], |r| {
            r.get(0)
        })
        .optional()?,
    )
}
#[cfg(windows)]
pub fn run(c: &Connection, verb: &str, id: &str, approved: bool) -> Result<Value> {
    let profile = PROFILES
        .iter()
        .find(|p| p.id == id)
        .context("Unknown Windows setting profile")?;
    let settings = profile
        .settings
        .iter()
        .map(|id| {
            SPECS
                .iter()
                .find(|s| s.id == *id)
                .map(ExplorerSetting)
                .context("Unknown profile setting")
        })
        .collect::<Result<Vec<_>>>()?;
    let refs = settings
        .iter()
        .map(|s| s as &dyn Setting)
        .collect::<Vec<_>>();
    execute(c, profile, &refs, verb, approved, &lock_dir()?)
}
fn execute(
    c: &Connection,
    profile: &Profile,
    keys: &[&dyn Setting],
    verb: &str,
    approved: bool,
    dir: &Path,
) -> Result<Value> {
    ensure!(
        matches!(verb, "preview" | "apply" | "undo"),
        "Unknown profile operation"
    );
    let id = profile.id;
    let _lock = if verb == "preview" {
        None
    } else {
        ensure!(approved, "Explicit --approve is required");
        Some(lock(dir)?)
    };
    let prior = phase(c, id)?;
    let mut changes = Vec::new();
    let mut preview = Vec::new();
    for &key in keys {
        let spec = key.spec();
        let owner = owner(c, spec.id)?;
        let owned = owner.as_deref() == Some(id);
        // Undo can only restore entries still in this snapshot. A pre-existing
        // or already restored preference must not prevent recovery of the rest.
        if verb == "undo" && !owned {
            continue;
        }
        let state = match transact_locked(c, key, "preview") {
            Ok(state) => state,
            Err(e)
                if verb == "preview" && prior.is_some() && !owned && !e.is::<rusqlite::Error>() =>
            {
                let mut row = metadata(spec);
                row["registryValue"] = Value::Null;
                row["valueUnavailable"] = json!(true);
                row["disposition"] = json!("unavailable, outside this recovery snapshot");
                preview.push(row);
                continue;
            }
            Err(e) => return Err(e),
        };
        let current: Option<u32> = serde_json::from_value(state["registryValue"].clone())?;
        let target = Some(spec.target);
        let disposition = if owned {
            "owned by this profile"
        } else if state["phase"].is_string() || owner.is_some() {
            "managed separately"
        } else if current == target {
            "already configured"
        } else {
            "change"
        };
        if disposition == "change" {
            changes.push((spec.id, current));
        }
        if verb == "apply" && disposition == "managed separately" {
            ensure!(
                state["phase"] == "applied" && current == target,
                "{} has a conflicting or interrupted transaction",
                spec.name
            );
        }
        preview.push(json!({"setting":spec.name,"id":spec.id,"registryValue":current,"targetRegistryValue":spec.target,"disposition":disposition,"effect":spec.effect,"registryPath":state["registryPath"],"valueName":spec.value}));
    }
    if verb == "preview" {
        return Ok(
            json!({"id":id,"name":profile.name,"phase":prior,"undoAvailable":prior.is_some(),"settings":preview}),
        );
    }
    if verb == "undo" {
        ensure!(prior.is_some(), "No changes owned by this profile");
        restore(c, id, keys)?;
        return Ok(json!({"id":id,"state":"restored","verified":true}));
    }
    ensure!(
        prior.as_deref() != Some("restoring"),
        "Finish restoring this profile before applying it again"
    );
    ensure!(
        prior.is_none() || changes.is_empty(),
        "A setting outside this profile's snapshot has changed. Undo this profile and preview a new transaction."
    );
    if prior.is_none() {
        if changes.is_empty() {
            return Ok(json!({"id":id,"state":"already-configured","undoAvailable":false}));
        }
        let tx = c.unchecked_transaction()?;
        tx.execute_batch(SCHEMA)?;
        tx.execute("INSERT INTO tweak_profiles VALUES(?,'prepared')", [id])?;
        for (setting, before) in changes {
            let original = serde_json::to_string(&before)?;
            tx.execute(
                "INSERT INTO tweak_profile_items VALUES(?,?,?)",
                params![setting, id, original],
            )?;
            tx.execute(
                "INSERT INTO tweaks VALUES(?,?,'prepared')",
                params![setting, original],
            )?;
        }
        tx.commit()?;
    }
    // A restarted process may resume the exact snapshot captured by the first attempt.
    for &key in keys {
        if owner(c, key.spec().id)?.as_deref() != Some(id) {
            continue;
        }
        if let Err(error) = transact_locked(c, key, "apply") {
            if prior.as_deref() == Some("applied") {
                return Err(error);
            }
            match restore(c, id, keys) {
                Ok(()) => bail!("Apply failed. The captured values were restored. {error}"),
                Err(recovery) => {
                    bail!("Apply failed. Recovery retained for profile undo. {error}. {recovery}")
                }
            }
        }
    }
    c.execute("UPDATE tweak_profiles SET phase='applied' WHERE id=?", [id])?;
    Ok(json!({"id":id,"state":"applied","verified":true,"undoAvailable":true}))
}
fn restore(c: &Connection, id: &str, keys: &[&dyn Setting]) -> Result<()> {
    c.execute(
        "UPDATE tweak_profiles SET phase='restoring' WHERE id=?",
        [id],
    )?;
    for &key in keys.iter().rev() {
        let setting = key.spec().id;
        if owner(c, setting)?.as_deref() != Some(id) {
            continue;
        }
        let saved: String = c.query_row(
            "SELECT original FROM tweak_profile_items WHERE setting=? AND profile=?",
            params![setting, id],
            |r| r.get(0),
        )?;
        let original: Option<u32> = serde_json::from_str(&saved)?;
        let journal = transact_locked(c, key, "status")?;
        if journal["phase"].is_string() {
            transact_locked(c, key, "undo")?;
        }
        ensure!(
            key.read()? == original,
            "{} changed externally during restore. Snapshot retained.",
            key.spec().name
        );
        c.execute(
            "DELETE FROM tweak_profile_items WHERE setting=? AND profile=?",
            params![setting, id],
        )?;
    }
    c.execute("DELETE FROM tweak_profiles WHERE id=?", [id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    struct Fake(&'static Spec, Cell<Option<u32>>, Cell<bool>);
    impl Setting for Fake {
        fn spec(&self) -> &Spec {
            self.0
        }
        fn read(&self) -> Result<Option<u32>> {
            Ok(self.1.get())
        }
        fn write(&self, value: Option<u32>) -> Result<()> {
            ensure!(!self.2.replace(false), "blocked fixture write");
            self.1.set(value);
            Ok(())
        }
    }
    fn journal() -> Result<Connection> {
        let c = Connection::open_in_memory()?;
        c.execute_batch("CREATE TABLE tweaks(id TEXT PRIMARY KEY,before_value TEXT,phase TEXT);CREATE TABLE events(at TEXT,operation TEXT,state TEXT);")?;
        Ok(c)
    }

    #[test]
    fn failed_batch_rolls_back_and_preserves_preexisting_settings() -> Result<()> {
        let c = journal()?;
        let dir = tempfile::tempdir()?;
        let a = Fake(&SPECS[0], Cell::new(None), Cell::new(false));
        let b = Fake(&SPECS[1], Cell::new(Some(2)), Cell::new(true));
        let d = Fake(&SPECS[4], Cell::new(Some(1)), Cell::new(false));
        let run = |op, yes| execute(&c, &PROFILES[0], &[&a, &b, &d], op, yes, dir.path());
        assert!(run("apply", false).is_err());
        assert!(run("apply", true).is_err());
        assert_eq!((a.read()?, b.read()?, d.read()?), (None, Some(2), Some(1)));
        assert!(phase(&c, PROFILES[0].id)?.is_none());
        run("apply", true)?;
        assert!(transact(&c, &a, "undo", true, dir.path()).is_err());
        assert_eq!(owner(&c, d.spec().id)?, None);
        b.1.set(None);
        b.2.set(true); // Detect any attempt to overwrite an external change.
        assert!(run("undo", true).is_err());
        assert!(b.2.replace(false));
        assert_eq!((a.read()?, b.read()?), (Some(0), None));
        assert_eq!(phase(&c, PROFILES[0].id)?.as_deref(), Some("restoring"));
        b.1.set(Some(1));
        run("undo", true)?;
        assert_eq!((a.read()?, b.read()?, d.read()?), (None, Some(2), Some(1)));
        Ok(())
    }

    #[test]
    fn unrelated_value_does_not_strand_a_new_or_interrupted_undo() -> Result<()> {
        for interrupted in [false, true] {
            let c = journal()?;
            let dir = tempfile::tempdir()?;
            let a = Fake(&SPECS[0], Cell::new(None), Cell::new(false));
            let b = Fake(&SPECS[1], Cell::new(Some(2)), Cell::new(false));
            let last = Fake(
                &SPECS[4],
                Cell::new(Some(if interrupted { 0 } else { 1 })),
                Cell::new(false),
            );
            let profile = &PROFILES[0];
            let run = |op, yes| execute(&c, profile, &[&a, &b, &last], op, yes, dir.path());
            let preview = run("preview", false)?;
            assert_eq!(preview["settings"][0]["disposition"], "change");
            assert_eq!(
                preview["settings"][2]["registryValue"],
                if interrupted { 0 } else { 1 }
            );
            assert_eq!(run("apply", true)?["verified"], true);
            if interrupted {
                b.2.set(true);
                assert!(run("undo", true).is_err());
                assert_eq!(phase(&c, profile.id)?.as_deref(), Some("restoring"));
                assert_eq!(last.read()?, Some(0));
            }
            assert_eq!(owner(&c, last.spec().id)?, None);
            last.1.set(Some(99));
            last.2.set(true); // A write attempt would consume this flag.
            let preview = run("preview", false)?;
            assert_eq!(preview["undoAvailable"], true);
            assert_eq!(preview["settings"][2]["valueUnavailable"], true);
            assert!(preview["settings"][2]["registryValue"].is_null());
            assert!(run("apply", true).is_err());
            assert!(run("undo", false).is_err());
            assert_eq!(owner(&c, a.spec().id)?.as_deref(), Some(profile.id));
            assert_eq!(owner(&c, b.spec().id)?.as_deref(), Some(profile.id));
            assert_eq!(run("undo", true)?["verified"], true);
            assert_eq!(
                (a.read()?, b.read()?, last.read()?),
                (None, Some(2), Some(99))
            );
            assert!(last.2.get());
            assert!(phase(&c, profile.id)?.is_none());
            assert!(run("preview", false).is_err()); // No recovery exception outside a snapshot.
        }
        Ok(())
    }

    #[test]
    fn inaccessible_non_member_is_not_read_on_undo_but_owned_conflicts_still_stop_it() -> Result<()>
    {
        struct Unavailable(Cell<usize>);
        impl Setting for Unavailable {
            fn spec(&self) -> &Spec {
                &SPECS[4]
            }
            fn read(&self) -> Result<Option<u32>> {
                self.0.set(self.0.get() + 1);
                bail!("fixture preference is unavailable")
            }
            fn write(&self, _: Option<u32>) -> Result<()> {
                panic!("not in snapshot")
            }
        }
        let c = journal()?;
        let dir = tempfile::tempdir()?;
        let a = Fake(&SPECS[0], Cell::new(None), Cell::new(false));
        let b = Fake(&SPECS[1], Cell::new(Some(2)), Cell::new(false));
        let d = Fake(&SPECS[4], Cell::new(Some(1)), Cell::new(false));
        let profile = &PROFILES[0];
        execute(&c, profile, &[&a, &b, &d], "apply", true, dir.path())?;
        // A broken journal must still surface, not become an unavailable preference.
        c.execute("INSERT INTO tweaks VALUES(?,NULL,'applied')", [d.spec().id])?;
        let err = execute(&c, profile, &[&a, &b, &d], "preview", false, dir.path()).unwrap_err();
        assert!(err.is::<rusqlite::Error>());
        c.execute("DELETE FROM tweaks WHERE id=?", [d.spec().id])?;
        let blocked = Unavailable(Cell::new(0));
        let run = |op, yes| execute(&c, profile, &[&a, &b, &blocked], op, yes, dir.path());
        assert_eq!(
            run("preview", false)?["settings"][2]["valueUnavailable"],
            true
        );
        assert!(run("apply", true).is_err());
        let reads = blocked.0.get();
        b.1.set(Some(99));
        b.2.set(true);
        assert!(run("preview", false).is_err());
        assert!(run("undo", true).is_err());
        assert!(b.2.replace(false));
        assert_eq!((a.read()?, b.read()?), (Some(0), Some(99)));
        assert_eq!(owner(&c, b.spec().id)?.as_deref(), Some(profile.id));
        b.1.set(Some(1));
        assert_eq!(run("undo", true)?["verified"], true);
        assert_eq!(blocked.0.get(), reads);
        assert_eq!((a.read()?, b.read()?), (None, Some(2)));
        Ok(())
    }

    #[test]
    fn undo_never_claims_a_member_owned_by_another_profile() -> Result<()> {
        let c = journal()?;
        let dir = tempfile::tempdir()?;
        let a = Fake(&SPECS[0], Cell::new(None), Cell::new(false));
        let b = Fake(&SPECS[1], Cell::new(Some(2)), Cell::new(false));
        let status = Fake(&SPECS[2], Cell::new(Some(1)), Cell::new(false));
        let tips = Fake(&SPECS[3], Cell::new(Some(1)), Cell::new(false));
        let shared = Fake(&SPECS[4], Cell::new(Some(0)), Cell::new(false));
        let file = |op, yes| execute(&c, &PROFILES[0], &[&a, &b, &shared], op, yes, dir.path());
        let folder = |op| {
            execute(
                &c,
                &PROFILES[1],
                &[&status, &tips, &shared],
                op,
                true,
                dir.path(),
            )
        };
        folder("apply")?;
        assert_eq!(
            file("preview", false)?["settings"][2]["disposition"],
            "managed separately"
        );
        file("apply", true)?;
        shared.1.set(Some(99));
        assert_eq!(
            file("preview", false)?["settings"][2]["valueUnavailable"],
            true
        );
        file("undo", true)?;
        assert_eq!(
            owner(&c, shared.spec().id)?.as_deref(),
            Some(PROFILES[1].id)
        );
        assert_eq!(
            (a.read()?, b.read()?, shared.read()?),
            (None, Some(2), Some(99))
        );
        assert!(folder("undo").is_err());
        shared.1.set(Some(1));
        folder("undo")?;
        assert_eq!(shared.read()?, Some(0));
        Ok(())
    }
}

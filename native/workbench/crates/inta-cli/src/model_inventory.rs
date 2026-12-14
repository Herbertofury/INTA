use super::{ENTRY_LIMIT, reparse};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::{
    env, fs,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use walkdir::WalkDir;

fn setting(key: &str, default: PathBuf) -> PathBuf {
    env::var_os(key)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .unwrap_or(default)
}
fn locations(home: &Path) -> Vec<(&'static str, PathBuf)> {
    let cache = setting("XDG_CACHE_HOME", home.join(".cache"));
    let hf = setting("HF_HOME", cache.join("huggingface"));
    vec![
        (
            "Ollama",
            setting("OLLAMA_MODELS", home.join(".ollama/models")),
        ),
        ("Hugging Face", setting("HF_HUB_CACHE", hf.join("hub"))),
        (
            "LM Studio",
            setting("INTA_LMSTUDIO_MODELS", home.join(".lmstudio/models")),
        ),
        (
            "LM Studio (legacy location)",
            home.join(".cache/lm-studio/models"),
        ),
        (
            "ComfyUI",
            setting("INTA_COMFYUI_MODELS", home.join("Documents/ComfyUI/models")),
        ),
    ]
}
fn check_path(p: &Path) -> Result<()> {
    ensure!(
        p.is_absolute() && p.parent().is_some(),
        "Expected a local model-store directory"
    );
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
        let Some(Component::Prefix(prefix)) = p.components().next() else {
            anyhow::bail!("Expected a local path")
        };
        let Prefix::Disk(d) = prefix.kind() else {
            anyhow::bail!("Network and device paths excluded")
        };
        ensure!(
            matches!(
                unsafe { GetDriveTypeW([u16::from(d), 58, 92, 0].as_ptr()) },
                2 | 3 | 6
            ),
            "Network volumes excluded"
        );
    }
    for dir in p.ancestors() {
        match fs::symlink_metadata(dir) {
            Ok(m) => ensure!(
                m.is_dir() && !reparse(&m),
                "Linked model-store paths excluded"
            ),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.into()),
        }
    }
    Ok(())
}
fn inventory(name: &str, path: &Path) -> Result<Value> {
    inventory_with_limits(name, path, ENTRY_LIMIT, Duration::from_secs(6))
}

fn inventory_with_limits(
    name: &str,
    path: &Path,
    entry_limit: usize,
    time_limit: Duration,
) -> Result<Value> {
    check_path(path)?;
    if !path.try_exists()? {
        return Ok(json!({"provider":name,"status":"location-absent","location":path}));
    }
    let mut files = 0usize;
    let mut bytes = 0u64;
    let mut errors = 0usize;
    let mut visited = 0usize;
    let mut excluded = 0usize;
    let mut links = 0usize;
    let start = Instant::now();
    let mut entries = WalkDir::new(path)
        .follow_links(false)
        .follow_root_links(false)
        .into_iter();
    // A filtered iterator can consume arbitrarily many excluded entries in one
    // next() call. Charge the root, every encountered name and every walk error
    // before pruning; do not descend into excluded caches or linked folders.
    let stopped = loop {
        if visited >= entry_limit {
            break Some("entry-limit");
        }
        if start.elapsed() >= time_limit {
            break Some("time-limit");
        }
        let Some(entry) = entries.next() else {
            break None;
        };
        visited += 1;
        // Directory enumeration itself can block on removable storage.
        if start.elapsed() >= time_limit {
            break Some("time-limit");
        }
        let Ok(entry) = entry else {
            errors += 1;
            continue;
        };
        if name == "Hugging Face"
            && entry.depth() == 1
            && !entry.file_name().to_string_lossy().starts_with("models--")
        {
            excluded += 1;
        } else {
            match entry.metadata() {
                Ok(m) if reparse(&m) => links += 1,
                Ok(m) => {
                    if m.is_file() {
                        files += 1;
                        bytes = bytes.saturating_add(m.len());
                    }
                    continue;
                }
                Err(_) => errors += 1,
            }
        }
        if entry.file_type().is_dir() {
            entries.skip_current_dir();
        }
    };
    Ok(json!({
        "provider": name,
        "status": if stopped.is_some() || errors > 0 { "partial" } else { "observed" },
        "location": path, "fileCount": files, "logicalBytes": bytes, "readErrors": errors,
        "entriesVisited": visited, "entryLimit": entry_limit, "timeLimitSeconds": time_limit.as_secs(),
        "excludedCacheEntries": excluded, "skippedReparsePoints": links, "stopReason": stopped,
    }))
}
pub fn models() -> Result<Value> {
    let home = PathBuf::from(
        env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
            .context("User profile unavailable")?,
    );
    let rows: Vec<_> = locations(&home)
        .iter()
        .map(|(name, path)| {
            inventory(name, path).unwrap_or_else(
                |e| json!({"provider":name,"status":"unavailable","detail":e.to_string()}),
            )
        })
        .collect();
    Ok(json!({
        "schemaVersion": 1, "kind": "models", "observedAt": crate::db::now(), "observations": rows,
        "scope": concat!(
            "Local model-store contents, including metadata. Logical bytes count each regular file entry. ",
            "Reparse points and links are skipped. Visited entries include the root, walk errors and ",
            "excluded names; skipped subtrees are not counted. Partial totals cover only the files observed. ",
            "Custom model paths can be selected through folder space analysis."
        )
    }))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn separates_model_repositories_from_datasets_and_secrets() -> Result<()> {
        let dir = tempfile::tempdir()?;
        for name in ["models--publisher--model", "datasets--publisher--data"] {
            fs::create_dir(dir.path().join(name))?;
            fs::write(dir.path().join(name).join("blob"), b"12345")?;
        }
        fs::write(dir.path().join("token"), b"ignore")?;
        let result = inventory("Hugging Face", dir.path())?;
        assert_eq!(result["status"], "observed");
        assert!(result["stopReason"].is_null());
        assert_eq!(result["entriesVisited"], 5);
        assert_eq!(result["entryLimit"], 100_000);
        assert_eq!(result["timeLimitSeconds"], 6);
        assert_eq!(result["excludedCacheEntries"], 2);
        assert_eq!(result["fileCount"], 1);
        assert_eq!(result["logicalBytes"], 5);
        assert_eq!(
            inventory("missing", &dir.path().join("missing"))?["status"],
            "location-absent"
        );
        Ok(())
    }

    #[test]
    fn excluded_cache_entries_use_the_same_budget_as_model_files() -> Result<()> {
        let dir = tempfile::tempdir()?;
        for i in 0..8 {
            let nested = dir.path().join(format!("datasets--ignored--{i}"));
            fs::create_dir(&nested)?;
            fs::write(nested.join("not-a-model"), b"ignored")?;
        }
        let result = inventory_with_limits("Hugging Face", dir.path(), 4, Duration::from_secs(6))?;
        assert_eq!(result["status"], "partial");
        assert_eq!(result["stopReason"], "entry-limit");
        assert_eq!(result["entriesVisited"], 4); // Root plus three excluded names.
        assert_eq!(result["excludedCacheEntries"], 3);
        assert_eq!(result["fileCount"], 0);
        assert_eq!(result["logicalBytes"], 0);
        assert_eq!(result["readErrors"], 0);
        Ok(())
    }

    #[test]
    fn elapsed_budget_does_not_claim_an_empty_store() -> Result<()> {
        let dir = tempfile::tempdir()?;
        fs::write(dir.path().join("model.bin"), b"123")?;
        let result = inventory_with_limits("Ollama", dir.path(), ENTRY_LIMIT, Duration::ZERO)?;
        assert_eq!(result["status"], "partial");
        assert_eq!(result["stopReason"], "time-limit");
        assert_eq!(result["entriesVisited"], 0);
        assert_eq!(result["readErrors"], 0);
        Ok(())
    }

    #[cfg(unix)]
    #[test]
    fn links_consume_budget_without_counting_their_targets() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let outside = tempfile::tempdir()?;
        fs::write(outside.path().join("blob"), b"not in this store")?;
        std::os::unix::fs::symlink(outside.path(), dir.path().join("linked"))?;
        fs::write(dir.path().join("blob"), b"12345")?;
        let result = inventory("Ollama", dir.path())?;
        assert_eq!(result["status"], "observed");
        assert_eq!(result["entriesVisited"], 3);
        assert_eq!(result["skippedReparsePoints"], 1);
        assert_eq!(result["readErrors"], 0);
        assert_eq!(result["fileCount"], 1);
        assert_eq!(result["logicalBytes"], 5);
        Ok(())
    }
}

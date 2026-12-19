use std::{
    ffi::OsString,
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

use serde_json::Value;

pub const CORE: &str = "inta.exe";
pub const CAPABILITIES: &str = "inta-capabilities.exe";

#[derive(Clone)]
pub struct Bridge {
    pub directory: PathBuf,
}

pub fn field(data: &Value, key: &str) -> String {
    data.get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned()
}

fn bounded(mut stream: impl Read, cap: usize) -> io::Result<(Vec<u8>, bool)> {
    let mut kept = Vec::new();
    let mut buf = [0u8; 16384];
    let mut truncated = false;
    loop {
        let n = stream.read(&mut buf)?;
        if n == 0 {
            return Ok((kept, truncated));
        }
        let count = n.min(cap - kept.len());
        kept.extend_from_slice(&buf[..count]);
        truncated |= count < n;
    }
}

impl Bridge {
    fn path(&self, name: &str) -> Result<PathBuf, String> {
        let p = self.directory.join(name);
        let m = fs::symlink_metadata(&p)
            .map_err(|_| format!("{name} is missing from this installation."))?;
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes() & 0x400 != 0 {
                return Err(format!("{name} is a redirected file."));
            }
        }
        if !m.is_file() {
            return Err(format!("{name} is not a regular application file."));
        }
        Ok(p)
    }
    pub fn json(&self, name: &str, args: &[&str], action: bool) -> Result<Value, String> {
        if !matches!(name, CORE | CAPABILITIES) {
            return Err("Unknown local backend.".into());
        }
        let mut cmd = Command::new(self.path(name)?);
        cmd.args(args)
            .current_dir(&self.directory)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let mut child = cmd.spawn().map_err(|e| e.to_string())?;
        let out = child.stdout.take().expect("configured stdout");
        let err = child.stderr.take().expect("configured stderr");
        let stdout = thread::spawn(move || bounded(out, 6 * 1024 * 1024));
        let stderr = thread::spawn(move || bounded(err, 16384));
        let started = Instant::now();
        let status = loop {
            if let Some(s) = child.try_wait().map_err(|e| e.to_string())? {
                break s;
            }
            if !action && started.elapsed() > Duration::from_secs(40) {
                let _ = child.kill();
                let _ = child.wait();
                return Err("The local query exceeded 40 seconds.".into());
            }
            thread::sleep(Duration::from_millis(35));
        };
        let (body, overflow) = stdout
            .join()
            .map_err(|_| "Output reader stopped")?
            .map_err(|e| e.to_string())?;
        let (errors, _) = stderr
            .join()
            .map_err(|_| "Error reader stopped")?
            .map_err(|e| e.to_string())?;
        if overflow {
            return Err("The local response exceeded the display limit.".into());
        }
        let value = serde_json::from_slice::<Value>(&body);
        if !status.success() {
            let msg = value
                .as_ref()
                .ok()
                .and_then(|v| v.pointer("/error/message"))
                .and_then(Value::as_str)
                .unwrap_or("");
            let e = String::from_utf8_lossy(&errors);
            let message = if msg.is_empty() { e.trim() } else { msg };
            return Err(if message.is_empty() {
                format!("{name} exited with {status}")
            } else {
                message.chars().take(2000).collect()
            });
        }
        let data = value.map_err(|_| format!("{name} returned an unreadable response."))?;
        if name == CAPABILITIES {
            if data.get("ok") != Some(&Value::Bool(true)) {
                return Err(field(&data["error"], "message"));
            }
            return data
                .get("result")
                .cloned()
                .ok_or_else(|| "The local capability response had no result.".into());
        }
        Ok(data)
    }
}

#[derive(Debug, Default, PartialEq)]
pub struct ViewState {
    pub appearance: Option<PathBuf>,
    pub forge: Option<PathBuf>,
}

fn metadata(path: &Path) -> io::Result<Option<fs::Metadata>> {
    let item = match fs::symlink_metadata(path) {
        Ok(item) => item,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
    };
    #[cfg(windows)]
    let redirected = {
        use std::os::windows::fs::MetadataExt;
        item.file_attributes() & 0x400 != 0
    };
    #[cfg(not(windows))]
    let redirected = item.is_symlink();
    if redirected {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(Some(item))
}

fn portable(root: &Path) -> io::Result<bool> {
    match metadata(&root.join("inta-portable.marker"))? {
        Some(m) if !m.is_file() => Err(io::ErrorKind::InvalidInput.into()),
        m => Ok(m.is_some()),
    }
}

fn check_directory(dir: &Path) -> io::Result<()> {
    use std::path::Component;
    if !dir.is_absolute() || dir.components().any(|c| c == Component::ParentDir) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    #[cfg(windows)]
    {
        use std::path::Prefix;
        if !matches!(dir.components().next(), Some(Component::Prefix(p))
            if matches!(p.kind(), Prefix::Disk(_) | Prefix::UNC(_, _)))
            || dir
                .components()
                .skip(1)
                .any(|p| p.as_os_str().to_string_lossy().contains(':'))
        {
            return Err(io::ErrorKind::InvalidInput.into());
        }
    }
    for parent in dir.ancestors().collect::<Vec<_>>().into_iter().rev() {
        check_folder(parent)?;
    }
    Ok(())
}

fn check_folder(path: &Path) -> io::Result<()> {
    if let Some(item) = metadata(path)?
        && (!item.is_dir()
            || (path.join("manifest.json").try_exists()?
                && path.join("manifest.p7s").try_exists()?))
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(())
}

// Use component boundaries, not a raw string prefix (base and base-copy are distinct).
fn in_payload(path: &Path, folder: &Path) -> bool {
    let mut parts = path.components();
    folder.components().all(|component| {
        parts.next().is_some_and(|part| {
            part == component
                || part.as_os_str().to_string_lossy().to_uppercase()
                    == component.as_os_str().to_string_lossy().to_uppercase()
        })
    })
}

// Direct launches beneath <portable>/base must select the launcher's outer state.
// Keep installed appearance and recipes in their original Desktop directory.
fn resolve_state(
    folder: &Path,
    configured: Option<PathBuf>,
    local: Option<PathBuf>,
) -> io::Result<ViewState> {
    let (root, flat) = if let Some(path) = configured {
        (path, false)
    } else if let Some(home) = folder.parent()
        && folder
            .file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case("base"))
        && portable(home)?
    {
        (home.join("state"), false)
    } else if portable(folder)? {
        (folder.join("state"), true)
    } else {
        (
            local.ok_or(io::ErrorKind::NotFound)?.join("INTA/Desktop"),
            false,
        )
    };
    if !flat && in_payload(&root, folder) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    check_directory(&root)?;
    let appearance = root.join("appearance.json");
    let forge = root.join("forge");
    Ok(ViewState {
        appearance: metadata(&appearance)
            .is_ok_and(|m| m.is_none_or(|v| v.is_file()))
            .then_some(appearance),
        forge: check_folder(&forge).is_ok().then_some(forge),
    })
}

pub fn view_state(folder: &Path) -> ViewState {
    resolve_state(
        folder,
        std::env::var_os("INTA_DATA_DIR").map(PathBuf::from),
        std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
    )
    .unwrap_or_default()
}

pub fn save(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let directory = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    check_directory(directory)?;
    if metadata(path)?.is_some_and(|file| !file.is_file()) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    fs::create_dir_all(directory)?;
    let mut filename = OsString::from("settings-");
    filename.push(std::process::id().to_string());
    filename.push(".tmp");
    let tmp = directory.join(filename);
    use std::io::Write;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp)?;
    let result = (|| {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn view_state_separates_direct_portable_copies_without_moving_installed_data() -> io::Result<()>
    {
        let root = std::env::temp_dir().join(format!(
            "inta-view-state-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root)?;
        let result = test_layouts(&root);
        fs::remove_dir_all(&root)?;
        result
    }

    fn test_layouts(root: &Path) -> io::Result<()> {
        let profile = root.join("local");
        let installed = root.join("installed/base");
        fs::create_dir_all(&installed)?;
        let local = |dir: &Path| resolve_state(dir, None, Some(profile.clone()));
        let paths = |dir: &Path| ViewState {
            appearance: Some(dir.join("appearance.json")),
            forge: Some(dir.join("forge")),
        };
        let legacy = profile.join("INTA/Desktop");
        fs::create_dir_all(legacy.join("forge"))?;
        fs::write(legacy.join("appearance.json"), b"installed")?;
        fs::write(legacy.join("forge/saved.json"), b"recipe")?;
        assert_eq!(local(&installed)?, paths(&legacy));
        assert!(resolve_state(&installed, None, None).is_err());
        for path in [
            installed.clone(),
            installed.join("state"),
            root.join("installed/BASE/state"),
        ] {
            assert!(resolve_state(&installed, Some(path), Some(profile.clone())).is_err());
        }
        let sibling = root.join("installed/base-copy");
        assert_eq!(
            resolve_state(&installed, Some(sibling.clone()), None)?,
            paths(&sibling)
        );
        for label in ["A", "B"] {
            let home = root.join(label);
            let base = home.join("base");
            fs::create_dir_all(&base)?;
            fs::write(home.join("inta-portable.marker"), [])?;
            fs::write(base.join("manifest.json"), [])?;
            fs::write(base.join("manifest.p7s"), [])?;
            let state = home.join("state");
            assert_eq!(local(&base)?, paths(&state));
            assert_eq!(local(&home)?, paths(&state));
            assert_eq!(
                resolve_state(&base, Some(state.clone()), None)?,
                paths(&state)
            );
            let custom = root.join("chosen");
            assert_eq!(
                resolve_state(&base, Some(custom.clone()), Some(profile.clone()))?,
                paths(&custom)
            );
            for invalid in [
                PathBuf::from("relative"),
                base.join("state"),
                state.join("../other"),
            ] {
                assert!(resolve_state(&base, Some(invalid), Some(profile.clone())).is_err());
            }
            assert!(!state.exists());
            save(&local(&base)?.appearance.unwrap(), label.as_bytes())?;
            assert_eq!(fs::read(state.join("appearance.json"))?, label.as_bytes());
            assert!(!state.join("forge").exists());
            assert!(!base.join("state").exists());
        }
        assert_eq!(fs::read(root.join("A/state/appearance.json"))?, b"A");
        let flat = root.join("flat");
        fs::create_dir(&flat)?;
        fs::write(flat.join("inta-portable.marker"), [])?;
        assert_eq!(local(&flat)?, paths(&flat.join("state")));
        assert!(resolve_state(&flat, Some(flat.join("state")), None).is_err());
        fs::create_dir_all(flat.join("state/appearance.json"))?;
        assert!(local(&flat)?.appearance.is_none());
        fs::write(flat.join("state/manifest.json"), [])?;
        fs::write(flat.join("state/manifest.p7s"), [])?;
        assert!(local(&flat).is_err());
        let unavailable = root.join("malformed");
        fs::create_dir_all(unavailable.join("inta-portable.marker"))?;
        assert!(local(&unavailable).is_err());
        let partial = root.join("partial");
        fs::create_dir_all(partial.join("appearance.json"))?;
        let state = resolve_state(&installed, Some(partial.clone()), None)?;
        assert!(state.appearance.is_none());
        assert_eq!(
            state.forge.as_deref(),
            Some(partial.join("forge").as_path())
        );
        assert_eq!(fs::read(legacy.join("appearance.json"))?, b"installed");
        assert_eq!(fs::read(legacy.join("forge/saved.json"))?, b"recipe");
        Ok(())
    }
}

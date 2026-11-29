use crate::projection::{project, snapshot};
use sha2::{Digest, Sha256};
use std::{
    ffi::OsString,
    fs::{File, OpenOptions},
    io::{self, Read},
    os::windows::fs::OpenOptionsExt,
    path::{Component, Path, PathBuf, Prefix},
    process::Command,
};

const BACKEND: &str = "Select a verified local x64 ExifTool executable and exact SHA-256.";
const WORKDIR: &str = "Select an empty, private local work directory.";
const PROGRAM: u64 = 32 * 1024 * 1024;

fn disk_path(path: &Path) -> bool {
    path.is_absolute()
        && matches!(
            path.components().next(),
            Some(Component::Prefix(prefix))
                if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_))
        )
        && path.components().skip(2).all(|part| match part {
            Component::Normal(name) => !name.to_string_lossy().contains(':'),
            _ => false,
        })
}

fn local(path: &Path, message: &'static str) -> Result<PathBuf, &'static str> {
    if !disk_path(path) {
        return Err(message);
    }
    let full = path.canonicalize().map_err(|_| message)?;
    if !disk_path(&full) {
        return Err(message);
    }
    Ok(full)
}

fn pinned_executable(path: &Path, pin: &str) -> Result<(PathBuf, File), &'static str> {
    if pin.len() != 64
        || !pin
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
    {
        return Err(BACKEND);
    }
    let full = local(path, BACKEND)?;
    if !full
        .file_name()
        .is_some_and(|n| n.eq_ignore_ascii_case("exiftool.exe"))
    {
        return Err(BACKEND);
    }
    // Hold a read handle that denies write/delete sharing through execution.
    // The complete package still belongs in a trusted, operator-owned directory.
    let file = OpenOptions::new()
        .read(true)
        .share_mode(1) // FILE_SHARE_READ
        .open(&full)
        .map_err(|_| BACKEND)?;
    if !file
        .metadata()
        .is_ok_and(|m| m.is_file() && (1..=PROGRAM).contains(&m.len()))
    {
        return Err(BACKEND);
    }
    let mut bytes = Vec::new();
    (&file)
        .take(PROGRAM + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| BACKEND)?;
    let digest: String = Sha256::digest(&bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if !(1..=PROGRAM as usize).contains(&bytes.len()) || digest != pin {
        return Err(BACKEND);
    }
    Ok((full, file))
}

pub fn run(args: &[OsString]) -> Result<String, &'static str> {
    let [operation, backend, pin, work] = args else {
        return Err("Use --help.");
    };
    if operation != "read-image-stdin" {
        return Err("Use --help.");
    }
    let (tool, _pin_guard) = pinned_executable(Path::new(backend), pin.to_str().ok_or(BACKEND)?)?;
    let work = local(Path::new(work), WORKDIR)?;
    if work.read_dir().map_err(|_| WORKDIR)?.next().is_some() {
        return Err(WORKDIR);
    }
    let system = std::env::var_os("SystemRoot").ok_or(BACKEND)?;
    let system = local(Path::new(&system), BACKEND)?;
    if !system.join("System32").is_dir() {
        return Err(BACKEND);
    }
    let bytes = snapshot(io::stdin().lock())?;
    let mut command = Command::new(tool);
    command
        .env_clear()
        .env("SystemRoot", &system)
        .env("WINDIR", &system)
        .env("PATH", system.join("System32"))
        .env("TMP", &work)
        .env("TEMP", &work)
        .current_dir(work);
    project(command, bytes)
}

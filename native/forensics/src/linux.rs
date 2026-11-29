use crate::projection::{INPUT, project, snapshot};
use sha2::{Digest, Sha256};
use std::{
    ffi::{CString, OsString},
    fs::{File, OpenOptions},
    io::Read,
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::{
            ffi::OsStrExt,
            fs::{MetadataExt, OpenOptionsExt},
        },
    },
    path::{Component, Path},
    process::Command,
};

const PROGRAM: u64 = 32 * 1024 * 1024;
const UNSAFE: &str =
    "Select an ordinary case-local file without links, mount changes or traversal.";

fn ordinary(path: &Path, dir: bool) -> bool {
    path.is_absolute()
        && path.canonicalize().is_ok_and(|p| p == path)
        && path
            .metadata()
            .is_ok_and(|m| if dir { m.is_dir() } else { m.is_file() })
}

fn case_file(root: &Path, relative: &Path) -> Result<File, &'static str> {
    if !ordinary(root, true)
        || relative.as_os_str().is_empty()
        || !relative
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err(UNSAFE);
    }
    let directory = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC)
        .open(root)
        .map_err(|_| UNSAFE)?;
    let name = CString::new(relative.as_os_str().as_bytes()).map_err(|_| UNSAFE)?;
    // The Linux ABI defines a zero-filled open_how as valid (mode stays zero).
    let mut how: libc::open_how = unsafe { std::mem::zeroed() };
    // O_PATH does not open a device or FIFO for I/O. Check the pinned inode
    // before re-opening it read-only via its own procfs descriptor.
    how.flags = (libc::O_PATH | libc::O_CLOEXEC) as u64;
    how.resolve = libc::RESOLVE_BENEATH
        | libc::RESOLVE_NO_SYMLINKS
        | libc::RESOLVE_NO_MAGICLINKS
        | libc::RESOLVE_NO_XDEV;
    // Linux resolves the entire file relative to the already-open case directory,
    // rejecting traversal and symlink races without a path/handle check gap.
    let fd = unsafe {
        libc::syscall(
            libc::SYS_openat2,
            directory.as_raw_fd(),
            name.as_ptr(),
            &how,
            size_of::<libc::open_how>(),
        )
    };
    if fd < 0 {
        return Err(UNSAFE);
    }
    let selected = unsafe { File::from_raw_fd(fd as i32) };
    let info = selected.metadata().map_err(|_| UNSAFE)?;
    if !info.is_file() || info.nlink() != 1 {
        return Err(UNSAFE);
    }
    let opened = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOATIME | libc::O_NONBLOCK | libc::O_CLOEXEC)
        .open(format!("/proc/self/fd/{}", selected.as_raw_fd()))
        .map_err(|_| UNSAFE)?;
    if !opened.metadata().is_ok_and(|m| {
        m.is_file() && m.nlink() == 1 && m.ino() == info.ino() && m.dev() == info.dev()
    }) {
        return Err(UNSAFE);
    }
    Ok(opened)
}

fn check_backend(tool: &Path, pin: &str, library: Option<&Path>) -> Result<(), &'static str> {
    let invalid =
        "Select a verified ExifTool binary and its exact SHA-256 from a trusted installation.";
    if !ordinary(tool, false)
        || tool.file_name().is_none_or(|s| s != "exiftool")
        || pin.len() != 64
        || !pin
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        || library.is_some_and(|path| {
            !ordinary(path, true) || path.as_os_str().as_bytes().contains(&b':')
        })
    {
        return Err(invalid);
    }
    let mut file = File::open(tool).map_err(|_| invalid)?;
    if !file
        .metadata()
        .is_ok_and(|m| (1..=PROGRAM).contains(&m.len()))
    {
        return Err(invalid);
    }
    let mut digest = Sha256::new();
    let mut bounded = Read::by_ref(&mut file).take(PROGRAM + 1);
    let mut buffer = [0u8; 8192];
    loop {
        let count = bounded.read(&mut buffer).map_err(|_| invalid)?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
    }
    let hex = digest
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    if bounded.limit() == 0 || bounded.limit() == PROGRAM + 1 || hex != pin {
        return Err(invalid);
    }
    Ok(())
}

pub fn run(args: &[OsString]) -> Result<String, &'static str> {
    let ([operation, root, relative, tool, pin], libraries) =
        args.split_at_checked(5).ok_or("Use --help.")?
    else {
        return Err("Use --help.");
    };
    if operation != "read-image" || libraries.len() > 1 {
        return Err("Use --help.");
    }
    let root = Path::new(root);
    let relative = Path::new(relative);
    let tool = Path::new(tool);
    let library = libraries.first().map(Path::new);
    let pin = pin.to_str().ok_or("Invalid backend digest.")?;
    check_backend(tool, pin, library)?;
    let input = case_file(root, relative)?;
    if !input
        .metadata()
        .is_ok_and(|m| (1..=INPUT as u64).contains(&m.len()))
    {
        return Err("Image must have between 1 byte and 16 MiB.");
    }
    let bytes = snapshot(input)?;
    let mut command = Command::new(tool);
    command
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .env("LC_ALL", "C")
        .current_dir("/");
    if let Some(library) = library {
        command.env("PERL5LIB", library);
    }
    project(command, bytes)
}

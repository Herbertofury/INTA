//! Read-only physical source, never an output device. Only create a fresh file
//! on a separately identified, single-extent destination. No restore writes.
use super::*;
use sha2::{Digest, Sha256};
use std::{
    fs::{File, OpenOptions},
    io::{self, Read, Seek, SeekFrom, Write},
    os::windows::{fs::OpenOptionsExt, io::AsRawHandle},
    sync::atomic::{AtomicBool, Ordering},
};
use windows_sys::Win32::System::{
    Ioctl::{IOCTL_DISK_GET_LENGTH_INFO, VOLUME_DISK_EXTENTS},
    IO::DeviceIoControl,
};
pub static BUSY: AtomicBool = AtomicBool::new(false);
pub static CANCEL: AtomicBool = AtomicBool::new(false);
struct Job {
    source: File,
    id: u32,
    size: u64,
    root: String,
    letter: String,
    destination: u32,
}
fn query<T: Default>(file: &File, code: u32) -> io::Result<T> {
    let mut value = T::default();
    let mut bytes = 0;
    let len = std::mem::size_of::<T>() as u32;
    if unsafe {
        DeviceIoControl(
            file.as_raw_handle(),
            code,
            null(),
            0,
            (&mut value as *mut T).cast(),
            len,
            &mut bytes,
            null_mut(),
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    if bytes < len {
        return Err(io::Error::other("Incomplete device response"));
    }
    Ok(value)
}
fn destination(root: &str) -> io::Result<u32> {
    let file = OpenOptions::new()
        .access_mode(0)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .open(root.trim_end_matches('\\'))?;
    let info: VOLUME_DISK_EXTENTS = query(&file, IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS)?;
    if info.NumberOfDiskExtents != 1 {
        return Err(io::Error::other("Cannot verify a single destination disk"));
    }
    Ok(info.Extents[0].DiskNumber)
}
fn ids() -> Vec<u32> {
    let mut buf = vec![0u16; 65536];
    let n = unsafe { QueryDosDeviceW(null(), buf.as_mut_ptr(), buf.len() as u32) };
    let mut v: Vec<_> = buf[..n as usize]
        .split(|v| *v == 0)
        .filter_map(|part| {
            String::from_utf16_lossy(part)
                .strip_prefix("PhysicalDrive")?
                .parse()
                .ok()
        })
        .collect();
    v.sort_unstable();
    v.dedup();
    v
}
fn eligible(source: u32, target: u32, free: u64, size: u64) -> bool {
    source != target && size > 0 && free >= size.saturating_add(1024 * 1024)
}
unsafe fn select(hw: HWND) -> Result<Option<Job>, String> {
    let mut choices = 0;
    for id in ids() {
        let Ok(source) = File::open(format!(r"\\.\PhysicalDrive{id}")) else {
            continue;
        };
        let Ok(size) = query::<u64>(&source, IOCTL_DISK_GET_LENGTH_INFO) else {
            continue;
        };
        for (letter, _, free) in volumes() {
            if letter == "X:\\" || !matches!(GetDriveTypeW(wide(&letter).as_ptr()), 2 | 3) {
                continue;
            }
            let mut name = [0; 64];
            if GetVolumeNameForVolumeMountPointW(wide(&letter).as_ptr(), name.as_mut_ptr(), 64) == 0
            {
                continue;
            }
            let root = String::from_utf16_lossy(
                &name[..name.iter().position(|&v| v == 0).unwrap_or_default()],
            );
            let Ok(target) = destination(&root) else {
                continue;
            };
            if !eligible(id, target, free, size) {
                continue;
            }
            choices += 1;
            let answer=message(hw,&format!("Create a verified raw image?\n\nRead from   PhysicalDrive{id}  ({})\nSave to   {letter}  on Disk {target}  ({} free)\n\nUse a write blocker for the source and a known-empty, healthy destination. The image includes private data and is not encrypted. This pass stops at the first read error. No deletes or overwrites.\n\nYes   Create new file      No   Next pair      Cancel   Exit",capacity(size),capacity(free)),MB_YESNOCANCEL|MB_ICONWARNING|MB_DEFBUTTON3);
            if answer == IDYES {
                return Ok(Some(Job {
                    source,
                    id,
                    size,
                    root,
                    letter,
                    destination: target,
                }));
            }
            if answer != IDNO {
                return Ok(None);
            }
        }
    }
    if choices == 0 {
        Err("No safe pair found. Connect a separate, writable local volume with more free space than the entire source disk. Locked, unrecognized and multi-extent destinations are excluded.".into())
    } else {
        Ok(None)
    }
}
fn transfer(
    source: &mut impl Read,
    out: &mut (impl Read + Write + Seek),
    size: u64,
    notify: impl Fn(&str, u64),
) -> io::Result<String> {
    let mut buf = vec![0; 1024 * 1024];
    let mut original = String::new();
    for stage in ["Imaging", "Verifying"] {
        let mut hash = Sha256::new();
        let mut n = 0;
        let mut last = None;
        while n < size {
            if CANCEL.load(Ordering::Acquire) {
                return Err(io::Error::new(
                    io::ErrorKind::Interrupted,
                    "Cancelled by technician",
                ));
            }
            let count = (size - n).min(buf.len() as u64) as usize;
            let data = &mut buf[..count];
            if stage == "Imaging" {
                source.read_exact(data)?;
                out.write_all(data)?;
            } else {
                out.read_exact(data)?;
            }
            hash.update(&*data);
            n += count as u64;
            let percent = ((n as u128 * 100) / size as u128) as u64;
            if last != Some(percent) {
                notify(stage, percent);
                last = Some(percent);
            }
        }
        let digest = format!("{:x}", hash.finalize());
        if stage == "Imaging" {
            original = digest;
            out.flush()?;
            out.seek(SeekFrom::Start(0))?;
        } else if digest != original {
            return Err(io::Error::other("Readback hash mismatch"));
        }
    }
    Ok(original)
}
struct Synced(File);
impl Read for Synced {
    fn read(&mut self, v: &mut [u8]) -> io::Result<usize> {
        self.0.read(v)
    }
}
impl Write for Synced {
    fn write(&mut self, v: &[u8]) -> io::Result<usize> {
        self.0.write(v)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.0.sync_all()
    }
}
impl Seek for Synced {
    fn seek(&mut self, v: SeekFrom) -> io::Result<u64> {
        self.0.seek(v)
    }
}
fn run(mut j: Job, notify: impl Fn(&str, u64)) -> io::Result<String> {
    if destination(&j.root)? != j.destination
        || j.id == j.destination
        || query::<u64>(&j.source, IOCTL_DISK_GET_LENGTH_INFO)? != j.size
    {
        return Err(io::Error::other("Device mapping changed"));
    }
    let name = format!(
        "INTA-Disk{}-{}.img",
        j.id,
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
    );
    let path = PathBuf::from(j.root).join(&name);
    let partial = path.with_extension("img.partial");
    let mut output = Synced(
        OpenOptions::new()
            .create_new(true)
            .read(true)
            .write(true)
            .share_mode(0)
            .open(&partial)?,
    );
    let digest = transfer(&mut j.source, &mut output, j.size, notify)?;
    drop(output);
    if unsafe { MoveFileW(wide(&partial).as_ptr(), wide(&path).as_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(format!("Image verified\n\nSource    PhysicalDrive{}\nOutput    {}{}\nBytes     {}\nSHA-256   {}\n\nThe output was flushed and read back. This is a raw disk image, not a filesystem repair.",j.id,j.letter,name,j.size,digest))
}
pub unsafe fn start(hw: HWND) {
    if BUSY.load(Ordering::Acquire) {
        return;
    }
    match select(hw) {
        Ok(Some(j)) => {
            let generation = STATE.with_borrow(|s| s.generation + 1);
            let addr = hw as isize;
            CANCEL.store(false, Ordering::Release);
            BUSY.store(true, Ordering::Release);
            show_report(hw, "Disk imaging", move || {
                let result = run(j, |stage, pct| {
                    let _=PIPE.get().unwrap().send((generation,format!("{stage}   {pct}%\n\nEsc cancels the job and retains an unverified .partial file.")));
                    PostMessageW(addr as HWND, READY, 0, 0);
                });
                BUSY.store(false, Ordering::Release);
                result.unwrap_or_else(|e| {
                    format!(
                        "Image not verified. Any partial data stays in the .partial file.\n\n{e}"
                    )
                })
            });
        }
        Ok(None) => {}
        Err(e) => {
            message(hw, &e, MB_ICONINFORMATION);
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    #[test]
    fn verified_exact_length() {
        let input = vec![23u8; 1048579];
        let mut out = Cursor::new(Vec::new());
        let sum = transfer(
            &mut input.as_slice(),
            &mut out,
            input.len() as u64,
            |_, _| {},
        )
        .unwrap();
        assert_eq!(sum, format!("{:x}", Sha256::digest(&input)));
        assert_eq!(out.into_inner(), input)
    }
    #[test]
    fn stops_on_short_read() {
        assert!(transfer(
            &mut [1u8; 3].as_slice(),
            &mut Cursor::new(Vec::new()),
            4,
            |_, _| {}
        )
        .is_err())
    }
    #[test]
    fn refuses_unsafe_pair() {
        assert!(!eligible(4, 4, u64::MAX, 8000));
        assert!(!eligible(0, 1, 9000, 8000));
        assert!(!eligible(0, 1, 9000, 0));
        assert!(eligible(0, 1, 4000000, 8000));
    }
}

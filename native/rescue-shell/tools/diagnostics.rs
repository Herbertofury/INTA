//! Native Windows PE diagnostics. No shell, persistent service or write-mode disk access.
use std::{env, ffi::c_void, io, os::windows::process::CommandExt, process::Command, ptr};

#[derive(Default)]
#[repr(C)]
struct Memory {
    length: u32,
    load: u32,
    total: u64,
    free: u64,
    page_total: u64,
    page_free: u64,
    virtual_total: u64,
    virtual_free: u64,
    virtual_extended: u64,
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GlobalMemoryStatusEx(stats: *mut Memory) -> i32;
    fn GetLogicalDrives() -> u32;
    fn GetDriveTypeW(path: *const u16) -> u32;
    fn GetDiskFreeSpaceExW(
        path: *const u16,
        available: *mut u64,
        total: *mut u64,
        free: *mut u64,
    ) -> i32;
    fn GetVolumeInformationW(
        path: *const u16,
        label: *mut u16,
        cap: u32,
        serial: *mut u32,
        max_len: *mut u32,
        flags: *mut u32,
        fs: *mut u16,
        fs_cap: u32,
    ) -> i32;
    fn QueryDosDeviceW(name: *const u16, buffer: *mut u16, limit: u32) -> u32;
    fn SetErrorMode(flags: u32) -> u32;
    fn GetFirmwareType(kind: *mut u32) -> i32;
    fn GetActiveProcessorCount(group: u16) -> u32;
    fn GetTickCount64() -> u64;
    fn CreateFileW(
        name: *const u16,
        access: u32,
        share: u32,
        security: *const c_void,
        creation: u32,
        flags: u32,
        template: *mut c_void,
    ) -> *mut c_void;
    fn DeviceIoControl(
        handle: *mut c_void,
        operation: u32,
        input: *const u8,
        input_len: u32,
        output: *mut u8,
        output_len: u32,
        returned: *mut u32,
        overlapped: *mut c_void,
    ) -> i32;
    fn CloseHandle(handle: *mut c_void) -> i32;
}

fn gib(bytes: u64) -> String {
    if bytes < 1024 * 1024 * 1024 {
        format!("{:.1} MiB", bytes as f64 / (1024. * 1024.))
    } else {
        format!("{:.2} GiB", bytes as f64 / (1024. * 1024. * 1024.))
    }
}
fn text(data: &[u16]) -> String {
    String::from_utf16_lossy(data.split(|v| *v == 0).next().unwrap_or_default())
        .chars()
        .filter(|c| !c.is_control())
        .collect()
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn memory() -> io::Result<()> {
    let mut s = Memory {
        length: size_of::<Memory>() as u32,
        ..Default::default()
    };
    if unsafe { GlobalMemoryStatusEx(&mut s) } == 0 {
        return Err(io::Error::last_os_error());
    }
    println!(
        "Memory · recovery environment\n\nInstalled and usable    {}\nAvailable               {}\nIn use                  {}%\nCommit limit            {}\nAvailable commit        {}\n\nThis is the booted environment, not the offline Windows installation.",
        gib(s.total),
        gib(s.free),
        s.load,
        gib(s.page_total),
        gib(s.page_free)
    );
    Ok(())
}
fn hardware() -> io::Result<()> {
    let mut fw = 0;
    let kind = if unsafe { GetFirmwareType(&mut fw) } != 0 {
        match fw {
            1 => "Legacy BIOS",
            2 => "UEFI",
            _ => "Unknown",
        }
    } else {
        "Unavailable"
    };
    println!(
        "System overview\n\nFirmware                {}\nProcessor               {}\nLogical processors      {}\nRecovery uptime         {} min\n",
        kind,
        env::var("PROCESSOR_IDENTIFIER").unwrap_or_else(|_| env::consts::ARCH.into()),
        unsafe { GetActiveProcessorCount(u16::MAX) },
        unsafe { GetTickCount64() } / 60000
    );
    memory()
}
fn volumes() -> io::Result<()> {
    let mask = unsafe { GetLogicalDrives() };
    if mask == 0 {
        return Err(io::Error::last_os_error());
    }
    println!("Mounted volumes · local paths\n");
    for letter in b'A'..=b'Z' {
        if mask & (1 << (letter - b'A')) == 0 {
            continue;
        }
        let path = format!("{}:\\", letter as char);
        let root = wide(&path);
        let kind = match unsafe { GetDriveTypeW(root.as_ptr()) } {
            2 => "Removable",
            3 => "Local",
            5 => "Optical",
            6 => "RAM disk",
            _ => continue,
        };
        let (mut label, mut fs) = ([0u16; 256], [0u16; 64]);
        if unsafe {
            GetVolumeInformationW(
                root.as_ptr(),
                label.as_mut_ptr(),
                256,
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                fs.as_mut_ptr(),
                64,
            )
        } == 0
        {
            println!("{path}  {kind}    {}\n", io::Error::last_os_error());
            continue;
        }
        let (mut total, mut free) = (0, 0);
        let size = if unsafe {
            GetDiskFreeSpaceExW(root.as_ptr(), ptr::null_mut(), &mut total, &mut free)
        } != 0
        {
            format!("{} free of {}", gib(free), gib(total))
        } else {
            format!("Capacity unavailable: {}", io::Error::last_os_error())
        };
        println!(
            "{path}  {kind}   {}   {}\n     {size}\n",
            text(&fs),
            text(&label)
        );
    }
    Ok(())
}
fn disk_id(name: &str) -> Option<u32> {
    let v = name.strip_prefix("PhysicalDrive")?;
    if v.is_empty() || !v.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    v.parse().ok()
}
fn disks() -> io::Result<Vec<u32>> {
    let mut buf = vec![0u16; 32768];
    let n = loop {
        let n = unsafe { QueryDosDeviceW(ptr::null(), buf.as_mut_ptr(), buf.len() as u32) };
        if n > 0 {
            break n as usize;
        }
        let err = io::Error::last_os_error();
        if err.raw_os_error() != Some(122) || buf.len() >= 1024 * 1024 {
            return Err(err);
        }
        buf.resize(buf.len() * 2, 0);
    };
    let mut ids: Vec<u32> = buf[..n]
        .split(|v| *v == 0)
        .filter_map(|part| disk_id(&text(part)))
        .collect();
    ids.sort_unstable();
    ids.dedup();
    if ids.is_empty() {
        println!(
            "No physical disk is visible to Windows PE. Check controller drivers and connections."
        )
    }
    Ok(ids)
}
fn field(buf: &[u8], pos: usize) -> String {
    let Some(bytes) = buf.get(pos..pos + 4) else {
        return String::new();
    };
    let offset = u32::from_le_bytes(bytes.try_into().unwrap()) as usize;
    if offset < 36 || offset >= buf.len() {
        return String::new();
    }
    buf[offset..]
        .iter()
        .take(128)
        .take_while(|b| **b != 0)
        .filter(|b| b.is_ascii_graphic() || **b == b' ')
        .map(|b| *b as char)
        .collect::<String>()
        .trim()
        .to_owned()
}
fn describe(id: u32) -> io::Result<String> {
    let path = wide(&format!(r"\\.\PhysicalDrive{id}"));
    // Query-only handle. No GENERIC_READ or GENERIC_WRITE on physical devices.
    let handle = unsafe { CreateFileW(path.as_ptr(), 0, 3, ptr::null(), 3, 0, ptr::null_mut()) };
    if handle as isize == -1 {
        return Err(io::Error::last_os_error());
    }
    let mut buf = [0u8; 4096];
    let mut count = 0;
    let query = [0u8; 12]; // StorageDeviceProperty, PropertyStandardQuery
    let result = unsafe {
        DeviceIoControl(
            handle,
            0x002d1400,
            query.as_ptr(),
            12,
            buf.as_mut_ptr(),
            buf.len() as u32,
            &mut count,
            ptr::null_mut(),
        )
    };
    let err = io::Error::last_os_error();
    unsafe { CloseHandle(handle) };
    if result == 0 {
        return Err(err);
    }
    if count < 36 || count as usize > buf.len() {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let buf = &buf[..count as usize];
    let bus = match u32::from_le_bytes(buf[28..32].try_into().unwrap()) {
        1 => "SCSI",
        3 => "ATA",
        7 => "USB",
        8 => "RAID",
        10 => "SAS",
        11 => "SATA",
        12 => "SD",
        13 => "MMC",
        14 | 15 => "Virtual",
        17 => "NVMe",
        _ => "Other bus",
    };
    let name = format!("{} {}", field(buf, 12), field(buf, 16));
    let revision = field(buf, 20);
    Ok(format!(
        "{bus}    {}\n        Firmware: {}",
        if name.trim().is_empty() {
            "Unknown device"
        } else {
            name.trim()
        },
        if revision.is_empty() {
            "Unknown"
        } else {
            &revision
        }
    ))
}
fn drives() -> io::Result<()> {
    println!("Physical drives · identification only\n");
    for id in disks()? {
        println!(
            "Disk {id}  {}\n",
            describe(id).unwrap_or_else(|err| format!("Could not query this drive: {err}"))
        );
    }
    Ok(())
}
fn health() -> io::Result<()> {
    let tool = env::current_exe()?
        .with_file_name("Smart")
        .join("smartctl.exe");
    if !tool.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            "smartctl is missing from the trusted image.",
        ));
    }
    println!(
        "Drive health · smartmontools 7.5\nRead-only query. No self-test or repair. Unsupported devices have unknown health.\n"
    );
    for id in disks()? {
        println!("Disk {id}\n");
        let output = Command::new(&tool)
            .current_dir(tool.parent().unwrap())
            .creation_flags(0x08000000)
            .args([
                "-q",
                "noserial",
                "-n",
                "standby",
                "-i",
                "-H",
                "-A",
                &format!("/dev/pd{id}"),
            ])
            .output()?;
        let status = output.status.code().unwrap_or(-1);
        let msg = match status {
            -1 => "Health could not be queried.",
            _ if status & 8 != 0 => "Device signals failure. Stop writes and prioritize recovery.",
            _ if status & 7 != 0 => {
                "Health unknown or incomplete. Check standby state, driver and controller support."
            }
            _ if status != 0 => "Review the reported drive warnings before continuing.",
            _ => "Query completed. A passing status cannot rule out failure.",
        };
        println!(
            "{msg}\n{}{}\n",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
    Ok(())
}
fn run() -> io::Result<()> {
    unsafe { SetErrorMode(0x0001 | 0x8000) };
    match env::args().nth(1).as_deref() {
        Some("hardware") => hardware(),
        Some("memory") => memory(),
        Some("volumes") => volumes(),
        Some("drives") => drives(),
        Some("health") => health(),
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Choose hardware, memory, volumes, drives or health.",
        )),
    }
}
fn main() {
    if let Err(e) = run() {
        println!("Diagnostics unavailable: {e}");
        std::process::exit(1)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strict_device_ids() {
        assert_eq!(disk_id("PhysicalDrive20"), Some(20));
        for s in [
            "PhysicalDrive1/",
            "PhysicalDrive",
            "PhysicalDrive+1",
            "PhysicalDrive 1",
            "PhysicalDrive9\ncmd",
        ] {
            assert_eq!(disk_id(s), None)
        }
    }
    #[test]
    fn no_untrusted_offsets() {
        let mut desc = [0u8; 48];
        assert_eq!(field(&desc, 12), "");
        desc[12] = 42;
        desc[42..].copy_from_slice(b"Disk\0x");
        assert_eq!(field(&desc, 12), "Disk");
        desc[12] = 200;
        assert_eq!(field(&desc, 12), "");
        assert_eq!(field(&desc[..4], 12), "")
    }
    #[test]
    fn utf16_read_and_size() {
        assert_eq!(text(&[65, 55, 0, 88]), "A7");
        assert_eq!(gib(1024 * 1024 * 1024), "1.00 GiB")
    }
}

#![windows_subsystem = "windows"]
use std::{
    cell::RefCell,
    ffi::OsStr,
    os::windows::{ffi::OsStrExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
    ptr::{null, null_mut},
    sync::mpsc,
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::Gdi::*,
    Storage::FileSystem::*,
    System::{LibraryLoader::*, SystemInformation::*},
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};
mod imaging;
const READY: u32 = WM_APP + 1;
const PAPER: u32 = 0xf3f6fb;
const INK: u32 = 0x142644;
const DIM: u32 = 0x50637e;
const BLUE: u32 = 0x2759c7;
const WHITE: u32 = 0xffffff;
const NAV: [&str; 7] = [
    "Overview",
    "Files",
    "Diagnostics",
    "Network",
    "Recovery",
    "News",
    "Field notes",
];
const HEAD: [&str; 7] = [
    "Rescue workspace",
    "Browse files",
    "Hardware & storage",
    "Network diagnostics",
    "Recovery tools",
    "Offline news",
    "Field notes",
];
const DESC: [&str; 7] = [
    "Browse local files, check hardware or open a recovery tool.",
    "Open a folder or preview a text file. Programs never run from here.",
    "Inspect this machine before deciding on repairs.",
    "Check the live recovery environment and its adapters.",
    "Inspect the boot environment and installed Windows images.",
    "This edition travels with your rescue media.",
    "Local technician reference",
];
const TASKS: [&[(&str, &str)]; 6] = [
    &[
        ("Drive health", "SMART and NVMe status"),
        ("File browser", "Open a drive or folder"),
        ("Storage map", "Disks, volumes and space"),
        ("Memory", "Capacity and available RAM"),
        ("Network", "Adapters and addresses"),
        ("Boot security", "Firmware and Secure Boot"),
    ],
    &[],
    &[
        ("Drive health", "Read SMART and NVMe data"),
        ("Physical disks", "Model and device details"),
        ("Volumes", "Filesystems and capacity"),
        ("System hardware", "Processor and platform"),
        ("Memory", "Installed and available RAM"),
        ("Devices", "Connected hardware"),
        ("Storage map", "Disk and volume inventory"),
        ("Encryption", "BitLocker status only"),
        ("Task Manager", "Open process monitor"),
    ],
    &[
        ("IP configuration", "Addresses, DHCP and DNS"),
        ("Interfaces", "Link state and adapter type"),
        ("Routes", "IPv4 routing table"),
        ("DNS cache", "Local resolver records"),
        ("Neighbors", "IPv4 neighbor table"),
        ("IPv6", "Interface addresses"),
    ],
    &[
        ("Boot security", "Firmware and Secure Boot"),
        ("Boot records", "Current boot store"),
        ("Encryption", "BitLocker status only"),
        ("Installed systems", "Locate Windows folders"),
        ("Mount points", "Volume IDs and paths"),
        ("Drivers", "Third-party driver inventory"),
        ("File manager", "7-Zip and local files"),
        ("CrystalDiskInfo", "Open disk health viewer"),
        ("Disk image", "Copy and verify a disk"),
    ],
    &[],
];
#[derive(Clone, Debug, PartialEq)]
enum Action {
    Tab(usize),
    Task(usize),
    Path(PathBuf),
    Up,
    Page(i32),
    Close,
    Power,
    Console,
    Refresh,
    Copy,
    Note(i32),
    ToggleReviewedNotes,
}
#[derive(Default)]
struct App {
    search: String,
    note: usize,
    total_notes: usize,
    reviewed_notes: bool,
    tab: usize,
    hit: Vec<(RECT, Action)>,
    focus: Option<usize>,
    hover: Option<usize>,
    report: Option<String>,
    generation: u64,
    edit: isize,
    folder: Option<PathBuf>,
    offset: usize,
    per: usize,
    entries: Vec<(PathBuf, bool, String)>,
    volumes: Vec<(String, u64, u64)>,
}
type Reply = (u64, String);
thread_local! {static STATE:RefCell<App>=RefCell::new(App::default());}
static PIPE: std::sync::OnceLock<mpsc::Sender<Reply>> = std::sync::OnceLock::new();
thread_local! {static RX:RefCell<Option<mpsc::Receiver<Reply>>>=const{RefCell::new(None)};}
fn wide(v: impl AsRef<OsStr>) -> Vec<u16> {
    v.as_ref().encode_wide().chain([0]).collect()
}
fn rect(x: i32, y: i32, w: i32, h: i32) -> RECT {
    RECT {
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
    }
}
fn rgb(c: u32) -> u32 {
    (c & 255) << 16 | (c & 0xff00) | c >> 16
}
fn system(name: &str) -> PathBuf {
    Path::new(r"X:\Windows\System32").join(name)
}
fn capacity(n: u64) -> String {
    if n < 1 << 30 {
        format!("{} MiB", n >> 20)
    } else {
        format!("{:.1} GiB", n as f64 / 1073741824.)
    }
}
fn volumes() -> Vec<(String, u64, u64)> {
    let mask = unsafe { GetLogicalDrives() };
    let mut out = Vec::new();
    for i in 0..26 {
        if mask & (1 << i) == 0 {
            continue;
        }
        let drive = format!("{}:\\", (b'A' + i) as char);
        let name = wide(&drive);
        let (mut total, mut free) = (0, 0);
        unsafe {
            if GetDriveTypeW(name.as_ptr()) == 4 {
                continue;
            }
            GetDiskFreeSpaceExW(name.as_ptr(), null_mut(), &mut total, &mut free);
        }
        out.push((drive, total, free));
    }
    out
}
fn cmd(name: &str, args: &[&str]) -> String {
    let path = if name == "inta-diagnostics.exe" {
        PathBuf::from(r"X:\INTA\Tools\inta-diagnostics.exe")
    } else {
        system(name)
    };
    match Command::new(path)
        .args(args)
        .creation_flags(0x08000000)
        .output()
    {
        Ok(o) => {
            let text = format!(
                "{}{}",
                String::from_utf8_lossy(&o.stdout),
                String::from_utf8_lossy(&o.stderr)
            );
            if o.status.success() && !text.trim().is_empty() {
                text
            } else {
                format!("{name} returned {}.\n{text}", o.status)
            }
        }
        Err(e) => format!("Could not open {name}. {e}"),
    }
}
fn inspect(title: &str) -> String {
    match title {
        "Drive health" => cmd("inta-diagnostics.exe", &["health"]),
        "Memory" => cmd("inta-diagnostics.exe", &["memory"]),
        "Physical disks" => cmd("inta-diagnostics.exe", &["drives"]),
        "System hardware" => cmd("inta-diagnostics.exe", &["hardware"]),
        "Volumes" => cmd("inta-diagnostics.exe", &["volumes"]),
        "Devices" => cmd("pnputil.exe", &["/enum-devices", "/connected"]),
        "Boot security" => {
            let _ = cmd("wpeutil.exe", &["UpdateBootInfo"]);
            let f = cmd(
                "reg.exe",
                &[
                    "query",
                    r"HKLM\SYSTEM\CurrentControlSet\Control",
                    "/v",
                    "PEFirmwareType",
                ],
            );
            let sb = cmd(
                "reg.exe",
                &[
                    "query",
                    r"HKLM\SYSTEM\CurrentControlSet\Control\SecureBoot\State",
                    "/v",
                    "UEFISecureBootEnabled",
                ],
            );
            format!(
                "Boot mode    {}\nSecure Boot  {}\n\n{f}\n{sb}",
                match f.split_whitespace().last() {
                    Some("0x1") => "BIOS",
                    Some("0x2") => "UEFI",
                    _ => "Unknown",
                },
                match sb.split_whitespace().last() {
                    Some("0x1") => "Enabled",
                    Some("0x0") => "Disabled",
                    _ => "Unknown",
                }
            )
        }
        "Storage map" => {
            let mut s = String::from("Mounted volumes\n\n");
            for (d, t, f) in volumes() {
                s += &format!("{d}    {} free of {}\n", capacity(f), capacity(t))
            }
            if let Ok(()) = std::fs::write(
                r"X:\Windows\Temp\inta-list.txt",
                b"list disk\r\nlist volume\r\nexit\r\n",
            ) {
                s += &cmd("diskpart.exe", &["/s", r"X:\Windows\Temp\inta-list.txt"])
            }
            s
        }
        "Encryption" => cmd("manage-bde.exe", &["-status"]),
        "IP configuration" => cmd("ipconfig.exe", &["/all"]),
        "Interfaces" => cmd("netsh.exe", &["interface", "show", "interface"]),
        "Routes" => cmd("netsh.exe", &["interface", "ipv4", "show", "route"]),
        "DNS cache" => cmd("ipconfig.exe", &["/displaydns"]),
        "Neighbors" => cmd("netsh.exe", &["interface", "ipv4", "show", "neighbors"]),
        "IPv6" => cmd("netsh.exe", &["interface", "ipv6", "show", "addresses"]),
        "Boot records" => cmd("bcdedit.exe", &["/enum", "all"]),
        "Installed systems" => {
            let mut s = String::from("Windows installations on mounted volumes outside X:\\\n");
            for (d, _, _) in volumes() {
                if d != "X:\\"
                    && Path::new(&d)
                        .join(r"Windows\System32\config\SYSTEM")
                        .is_file()
                {
                    s += &format!("\n{d}Windows\n")
                }
            }
            if s.lines().count() == 1 {
                s += "\nNone visible. Locked or unmounted volumes may be unavailable."
            }
            s
        }
        "Mount points" => cmd("mountvol.exe", &[]),
        "Drivers" => cmd("pnputil.exe", &["/enum-drivers"]),
        "Event logs" => cmd("wevtutil.exe", &["el"]),
        "Offline news" => std::fs::read_to_string(system("inta-news.txt"))
            .unwrap_or_else(|e| format!("No bundled news edition. {e}")),
        _ => "This check is unavailable.".into(),
    }
}

unsafe fn panel(dc: HDC, r: RECT, c: u32, radius: i32) {
    let b = CreateSolidBrush(rgb(c));
    if radius > 0 {
        let pen = SelectObject(dc, GetStockObject(NULL_PEN));
        let prev = SelectObject(dc, b);
        RoundRect(dc, r.left, r.top, r.right, r.bottom, radius, radius);
        SelectObject(dc, prev);
        SelectObject(dc, pen);
    } else {
        FillRect(dc, &r, b);
    }
    DeleteObject(b);
}
unsafe fn font(size: i32, bold: bool) -> HFONT {
    CreateFontW(
        -size,
        0,
        0,
        0,
        if bold { 650 } else { 400 },
        0,
        0,
        0,
        1,
        0,
        0,
        5,
        0,
        wide(if bold { "Segoe UI" } else { "Tahoma" }).as_ptr(),
    )
}
unsafe fn text(dc: HDC, r: RECT, s: &str, size: i32, c: u32, bold: bool) {
    let f = font(size, bold);
    let old = SelectObject(dc, f);
    SetTextColor(dc, rgb(c));
    let mut area = r;
    DrawTextW(
        dc,
        wide(s).as_ptr(),
        -1,
        &mut area,
        DT_NOPREFIX | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS,
    );
    SelectObject(dc, old);
    DeleteObject(f);
}
unsafe fn logo(dc: HDC, x: i32, y: i32) {
    let rgba = include_bytes!(concat!(env!("OUT_DIR"), "/mark.rgba"));
    for i in 0..48 {
        for j in 0..48 {
            let n = ((i * 64 / 48) * 64 + j * 64 / 48) * 4;
            let a = rgba[n + 3] as u32;
            if a > 0 {
                let channel = |k: usize| (rgba[n + k] as u32 * a + 255 * (255 - a)) / 255;
                SetPixelV(
                    dc,
                    x + j as i32,
                    y + i as i32,
                    channel(0) | (channel(1) << 8) | (channel(2) << 16),
                );
            }
        }
    }
}
const ICONS: [&str; 7] = ["⌂", "▤", "✚", "◎", "◇", "☷", "≡"];
impl App {
    unsafe fn button(
        &mut self,
        dc: HDC,
        r: RECT,
        a: Action,
        main: &str,
        sub: &str,
        selected: bool,
    ) {
        let idx = self.hit.len();
        let hot = self.hover == Some(idx) || self.focus == Some(idx);
        let nav = matches!(a, Action::Tab(_));
        let c = if selected {
            BLUE
        } else if hot {
            0xe3edff
        } else if nav {
            WHITE
        } else {
            0xffffff
        };
        if hot {
            panel(
                dc,
                rect(
                    r.left - 2,
                    r.top - 2,
                    r.right - r.left + 4,
                    r.bottom - r.top + 4,
                ),
                0x82a4ef,
                16,
            );
        }
        panel(dc, r, c, 14);
        let (x, y, w, h) = (r.left, r.top, r.right - r.left, r.bottom - r.top);
        let fg = if selected { WHITE } else { INK };
        if let Action::Tab(id) = a {
            text(
                dc,
                rect(x + 13, y, 25, h),
                ICONS[id],
                21,
                if selected { WHITE } else { BLUE },
                false,
            );
            text(dc, rect(x + 43, y, w - 48, h), main, 16, fg, true);
        } else if sub.is_empty() {
            text(dc, rect(x + 12, y, w - 18, h), main, 15, fg, true);
        } else {
            let row = matches!(a, Action::Path(_));
            let accent = [BLUE, 0x057b77, 0x7549b4, 0xb15e23, 0x26629a, 0x506089][idx % 6];
            if row {
                panel(dc, rect(x + 13, y + 12, 4, h - 24), accent, 4);
            } else {
                panel(
                    dc,
                    rect(x + 15, y + 14, 31, 28),
                    [0xe7efff, 0xe1f5f3, 0xefe9ff, 0xffeee1, 0xe3f0ff, 0xe9edf5][idx % 6],
                    10,
                );
                let n = match a {
                    Action::Task(n) => n + 1,
                    _ => idx + 1,
                };
                text(
                    dc,
                    rect(x + 21, y + 14, 26, 28),
                    &format!("{n:02}"),
                    14,
                    accent,
                    true,
                );
                text(dc, rect(x + w - 29, y + 10, 24, 28), "›", 25, DIM, false);
            }
            let dy = if row { (h - 41) / 2 } else { h - 60 };
            let dx = if row { 28 } else { 15 };
            text(
                dc,
                rect(x + dx, y + dy, w - dx - 7, 23),
                main,
                if row { 16 } else { 18 },
                fg,
                true,
            );
            text(
                dc,
                rect(x + dx, y + dy + 23, w - dx - 6, 20),
                sub,
                14,
                DIM,
                false,
            );
        }
        self.hit.push((r, a));
    }
    unsafe fn draw(&mut self, _hw: HWND, dc: HDC, w: i32, h: i32) {
        self.hit.clear();
        SetBkMode(dc, TRANSPARENT as i32);
        panel(dc, rect(0, 0, w, h), PAPER, 0);
        let side = if w >= 1100 { 224 } else { 184 };
        let x = side + 28;
        let width = w - x - 28;
        panel(dc, rect(0, 0, side, h), WHITE, 0);
        panel(dc, rect(side, 0, 1, h), 0xdce3ef, 0);
        logo(dc, 18, 22);
        text(dc, rect(77, 21, 101, 29), "INTA", 25, INK, true);
        text(dc, rect(78, 48, 100, 20), "RESCUE", 13, DIM, true);
        for i in 0..NAV.len() {
            self.button(
                dc,
                rect(12, 98 + i as i32 * 49, side - 24, 40),
                Action::Tab(i),
                NAV[i],
                "",
                self.tab == i,
            )
        }
        self.button(
            dc,
            rect(12, h - 105, side - 24, 38),
            Action::Console,
            "Terminal   F10",
            "",
            false,
        );
        self.button(
            dc,
            rect(12, h - 59, side - 24, 38),
            Action::Power,
            "Power options",
            "",
            false,
        );
        text(
            dc,
            rect(x, 23, width - 215, 20),
            "WINDOWS 11 PE     /     X64",
            13,
            BLUE,
            true,
        );
        panel(dc, rect(w - 201, 22, 173, 31), 0xdcefeb, 14);
        panel(dc, rect(w - 187, 34, 8, 8), 0x068477, 8);
        text(
            dc,
            rect(w - 169, 22, 140, 31),
            "Local session",
            15,
            0x12665d,
            true,
        );
        text(
            dc,
            rect(x, 51, width - 12, 46),
            self.report.as_deref().unwrap_or(HEAD[self.tab]),
            33,
            INK,
            true,
        );
        if self.report.is_some() {
            self.button(
                dc,
                rect(x, 107, 132, 38),
                Action::Close,
                "Back   Esc",
                "",
                false,
            );
            self.button(
                dc,
                rect(x + 145, 107, 138, 38),
                Action::Copy,
                "Copy report",
                "",
                false,
            );
            if self.tab == 6 && !self.reviewed_notes {
                let term = if self.search.is_empty() {
                    "Type to search notes…"
                } else {
                    &self.search
                };
                panel(dc, rect(x + 292, 107, width - 292, 38), WHITE, 12);
                text(
                    dc,
                    rect(x + 305, 107, width - 310, 38),
                    term,
                    16,
                    BLUE,
                    false,
                );
            }
            let extra = if self.tab == 6 && !self.reviewed_notes {
                if self.note > 0 {
                    self.button(
                        dc,
                        rect(x, 158, 130, 34),
                        Action::Note(-1),
                        "Previous",
                        "",
                        false,
                    );
                }
                if self.note + 1 < self.total_notes {
                    self.button(
                        dc,
                        rect(x + 145, 158, 138, 34),
                        Action::Note(1),
                        "Next",
                        "",
                        false,
                    );
                }
                text(
                    dc,
                    rect(x + 303, 158, width - 310, 34),
                    "Left / Right   Browse results",
                    14,
                    DIM,
                    false,
                );
                self.button(
                    dc,
                    rect(x, 196, width.min(242), 34),
                    Action::ToggleReviewedNotes,
                    "Reviewed recovery   F8",
                    "",
                    false,
                );
                88
            } else {
                0
            };
            MoveWindow(self.edit as HWND, x, 158 + extra, width, h - 214 - extra, 1);
            ShowWindow(self.edit as HWND, SW_SHOWNA);
        } else {
            text(dc, rect(x, 96, width, 26), DESC[self.tab], 16, DIM, false);
            if self.tab == 1 {
                self.button(dc, rect(x, 136, 83, 35), Action::Up, "Up", "", false);
                self.button(
                    dc,
                    rect(x + 91, 136, 91, 35),
                    Action::Refresh,
                    "Refresh",
                    "",
                    false,
                );
                let path = self
                    .folder
                    .as_ref()
                    .map(|p| p.display().to_string())
                    .unwrap_or_else(|| "This computer".into());
                text(
                    dc,
                    rect(x + 194, 136, width - 194, 35),
                    &path,
                    15,
                    INK,
                    true,
                );
                self.per = ((h - 280) / 60).max(1) as usize;
                let end = (self.offset + self.per).min(self.entries.len());
                for i in self.offset..end {
                    let (p, _, detail) = self.entries[i].clone();
                    let title = p
                        .file_name()
                        .unwrap_or_else(|| p.as_os_str())
                        .to_string_lossy()
                        .to_string();
                    self.button(
                        dc,
                        rect(x, 184 + 60 * (i - self.offset) as i32, width, 54),
                        Action::Path(p),
                        &title,
                        &detail,
                        false,
                    );
                }
                if end == 0 {
                    text(
                        dc,
                        rect(x, 192, width, 36),
                        "No items in this location.",
                        16,
                        DIM,
                        false,
                    );
                }
                if self.offset > 0 {
                    self.button(
                        dc,
                        rect(x, h - 92, 100, 36),
                        Action::Page(-1),
                        "Previous",
                        "",
                        false,
                    );
                }
                if end < self.entries.len() {
                    self.button(
                        dc,
                        rect(x + 110, h - 92, 100, 36),
                        Action::Page(1),
                        "Next",
                        "",
                        false,
                    );
                }
                text(
                    dc,
                    rect(x + 228, h - 92, width - 228, 36),
                    &format!("{end} of {} items", self.entries.len()),
                    15,
                    DIM,
                    false,
                );
            } else {
                let home = self.tab == 0;
                let tall = h >= 670;
                let mut top = 142;
                if home {
                    let mut mem: MEMORYSTATUSEX = std::mem::zeroed();
                    mem.dwLength = std::mem::size_of_val(&mem) as u32;
                    GlobalMemoryStatusEx(&mut mem);
                    let hh = if tall { 116 } else { 78 };
                    panel(dc, rect(x, top, width, hh), INK, 24);
                    let space = (width - 24) / 3;
                    let metrics = [
                        ("Available memory", capacity(mem.ullAvailPhys)),
                        ("Mounted volumes", self.volumes.len().to_string()),
                        ("Runtime", "Windows PE".into()),
                    ];
                    for (i, (key, value)) in metrics.iter().enumerate() {
                        let left = x + 22 + i as i32 * space;
                        text(
                            dc,
                            rect(left, top + hh / 2 - 29, space - 6, 22),
                            key,
                            15,
                            0xbad1ff,
                            false,
                        );
                        text(
                            dc,
                            rect(left, top + hh / 2 - 6, space - 6, 36),
                            value,
                            if tall { 25 } else { 21 },
                            WHITE,
                            true,
                        );
                    }
                    top += hh + 17;
                }
                let cols = 3;
                let gap = 12;
                let cw = (width - gap * 2) / cols;
                let rows = (TASKS[self.tab].len() as i32 + 2) / 3;
                let ch = ((h - top - 56) / rows - gap).clamp(88, 141);
                for (i, (main, sub)) in TASKS[self.tab].iter().enumerate() {
                    let n = i as i32;
                    self.button(
                        dc,
                        rect(
                            x + n % cols * (cw + gap),
                            top + n / cols * (ch + gap),
                            cw,
                            ch,
                        ),
                        Action::Task(i),
                        main,
                        sub,
                        false,
                    );
                }
                let bottom = top + rows * (ch + gap);
                if home && h - bottom >= 119 {
                    panel(dc, rect(x, bottom, width, 68), 0xe4edfa, 16);
                    text(
                        dc,
                        rect(x + 16, bottom + 7, width - 32, 22),
                        "Protect the original drive",
                        16,
                        INK,
                        true,
                    );
                    text(dc,rect(x+16,bottom+30,width-32,26),"Windows can write disk IDs during startup. Use a write blocker for recovery.",15,INK,false);
                }
            }
        }
        text(dc,rect(x,h-42,width,23),"F1–F7   Sections      /      Tab   Move      /      Enter   Open      /      Esc   Back",14,DIM,false);
    }
}

unsafe fn message(hwnd: HWND, s: &str, flags: u32) -> i32 {
    MessageBoxW(hwnd, wide(s).as_ptr(), wide("INTA Rescue").as_ptr(), flags)
}
unsafe fn launch(hwnd: HWND, exe: PathBuf, args: &[&str]) {
    if let Err(e) = Command::new(&exe)
        .args(args)
        .current_dir(exe.parent().unwrap())
        .spawn()
    {
        message(
            hwnd,
            &format!("Cannot open {}.\n{e}", exe.display()),
            MB_ICONERROR,
        );
    }
}
unsafe fn show_report(hw: HWND, title: &str, work: impl FnOnce() -> String + Send + 'static) {
    let id = STATE.with_borrow_mut(|s| {
        s.generation += 1;
        s.report = Some(title.into());
        s.focus = None;
        s.hover = None;
        SetWindowTextW(s.edit as HWND, wide("Reading…").as_ptr());
        s.generation
    });
    let hwnd = hw as isize;
    std::thread::spawn(move || {
        let result = work();
        let _ = PIPE.get().unwrap().send((id, result));
        PostMessageW(hwnd as HWND, READY, 0, 0);
    });
}
unsafe fn browse(hw: HWND, folder: Option<PathBuf>) {
    let mut list = Vec::new();
    if let Some(dir) = &folder {
        match std::fs::read_dir(dir) {
            Ok(entries) => {
                for entry in entries.flatten() {
                    let Ok(m) = entry.metadata() else { continue };
                    use std::os::windows::fs::MetadataExt;
                    if m.file_attributes() & 0x400 != 0 {
                        continue;
                    }
                    list.push((
                        entry.path(),
                        m.is_dir(),
                        if m.is_dir() {
                            "Folder".into()
                        } else {
                            format!("{} bytes", m.len())
                        },
                    ));
                }
                list.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
            }
            Err(e) => {
                message(hw, &e.to_string(), MB_ICONWARNING);
                return;
            }
        }
    } else {
        for (d, t, f) in volumes() {
            list.push((
                PathBuf::from(&d),
                true,
                if t > 0 {
                    format!("{} free of {}", capacity(f), capacity(t))
                } else {
                    "Capacity unavailable".into()
                },
            ));
        }
    }
    STATE.with_borrow_mut(|s| {
        s.entries = list;
        s.offset = 0;
        s.folder = folder;
        s.focus = None;
    });
}
fn notes(query: &str) -> Vec<&'static str> {
    let terms: Vec<_> = query.split_whitespace().map(str::to_lowercase).collect();
    let matches: Vec<_> = include_str!(concat!(env!("OUT_DIR"), "/notes.txt"))
        .split('\x0c')
        .filter(|entry| {
            let content = entry.to_lowercase();
            terms.iter().all(|t| content.contains(t))
        })
        .collect();
    matches
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn offline_notes_cover_the_shared_catalog_and_filter_by_all_words() {
        assert!(notes("").len() >= 95);
        let matched = notes("ReCovery  LETTERS");
        assert!(matched
            .iter()
            .any(|s| s.contains("boot-check-recovery-drive-letters")));
        assert!(matched.iter().all(|s| s.to_lowercase().contains("letters")));
        assert!(notes("unmatched_strict_fixture_42").is_empty());
    }
    #[test]
    #[ignore = "Only run opt-in on an isolated Windows runner, never an owner's normal desktop"]
    fn reviewed_recovery_round_trip_in_native_controls() {
        struct Window(HWND);
        impl Drop for Window {
            fn drop(&mut self) {
                unsafe { DestroyWindow(self.0); }
            }
        }
        fn window_text(edit: HWND) -> String {
            let size = unsafe { GetWindowTextLengthW(edit) };
            assert!(size >= 0 && size < 100_000);
            let mut buffer = vec![0; size as usize + 1];
            let count = unsafe { GetWindowTextW(edit, buffer.as_mut_ptr(), size + 1) };
            String::from_utf16(&buffer[..count as usize]).unwrap()
        }

        unsafe {
            // This does not call main(), volumes(), wpeinit or any device/tool entry.
            // The normal handlers run on our two disposable, native Windows controls only.
            let instance = GetModuleHandleW(null());
            let hwnd = CreateWindowExW(
                0, wide("STATIC").as_ptr(), wide("INTA reviewed guide fixture").as_ptr(),
                WS_OVERLAPPEDWINDOW, 0, 0, 1000, 760, null_mut(), null_mut(), instance, null(),
            );
            assert!(!hwnd.is_null());
            let _window = Window(hwnd);
            let edit = CreateWindowExW(
                0, wide("EDIT").as_ptr(), null(), WS_CHILD | WS_VSCROLL | ES_READONLY as u32 | ES_MULTILINE as u32,
                0, 0, 620, 520, hwnd, null_mut(), instance, null(),
            );
            assert!(!edit.is_null());
            STATE.with_borrow_mut(|s| {
                *s = App { edit: edit as isize, ..App::default() };
            });
            ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            ShowWindow(edit, SW_SHOWNA);
            assert!(GetWindowLongW(edit, GWL_STYLE) as u32 & ES_READONLY as u32 != 0);
            assert!(key(hwnd, VK_F7));
            STATE.with_borrow_mut(|s| s.search = "windows".into());
            show_note(hwnd, 0);
            assert!(notes("windows").len() > 1);
            assert!(key(hwnd, VK_RIGHT));
            let selected = window_text(edit);
            assert!(selected.contains("Field note 2 of"));
            assert_eq!(GetFocus(), edit, "the native review control did not receive focus");

            assert!(key(hwnd, VK_F8));
            let reviewed = window_text(edit);
            assert!(reviewed.contains("REVISION 3 / current in this bundle"));
            assert!(reviewed.contains("REVISION 1 / historical"));
            assert!(reviewed.contains("Work only from a healthy verified copy"));
            assert!(reviewed.contains("Tool documentation links are not offered"));
            assert!(reviewed.contains("Nothing starts a tool"));
            assert!(key(hwnd, VK_ESCAPE));
            assert_eq!(GetFocus(), edit, "native focus did not return to Field Notes");
            assert_eq!(window_text(edit), selected);
            STATE.with_borrow(|s| {
                assert!(!s.reviewed_notes && s.tab == 6 && s.note == 1 && s.search == "windows");
            });
        }
    }

    #[test]
    fn every_navigation_section_has_a_render_path() {
        assert_eq!(HEAD.len(), NAV.len());
        assert_eq!(DESC.len(), NAV.len());
        assert_eq!(ICONS.len(), NAV.len());
        for i in 0..NAV.len() {
            if !matches!(i, 1 | 5 | 6) {
                assert!((1..=9).contains(&TASKS[i].len()));
            }
        }
    }
}
unsafe fn show_note(hw: HWND, change: i32) {
    show_note_view(hw, Some(change));
}

unsafe fn show_note_view(hw: HWND, change: Option<i32>) {
    let (edit, body) = STATE.with_borrow_mut(|s| {
        let results = notes(&s.search);
        s.total_notes = results.len();
        s.note = if change == Some(0) {
            0
        } else {
            s.note
                .saturating_add_signed(change.unwrap_or(0) as isize)
                .min(results.len().saturating_sub(1))
        };
        let content = match results.get(s.note) {
            Some(entry) => format!(
                "Field note {} of {}    /    Check the target OS before repair\n\n{}",
                s.note + 1,
                results.len(),
                entry
            ),
            None => "No matching field notes. Use Backspace to broaden your search.".to_owned(),
        };
        (s.edit as HWND, content.replace('\n', "\r\n"))
    });
    SetWindowTextW(edit, wide(body).as_ptr());
    InvalidateRect(hw, null(), 0);
}
unsafe fn act(hw: HWND, a: Action) {
    if imaging::BUSY.load(std::sync::atomic::Ordering::Acquire) {
        if a == Action::Close
            && message(
                hw,
                "Cancel this disk image and leave the partial file unverified?",
                MB_YESNO | MB_DEFBUTTON2 | MB_ICONWARNING,
            ) == IDYES
        {
            imaging::CANCEL.store(true, std::sync::atomic::Ordering::Release);
        }
        return;
    }
    let (tab, folder, edit) = STATE.with_borrow_mut(|s| {
        s.focus = None;
        s.hover = None;
        (s.tab, s.folder.clone(), s.edit as HWND)
    });
    match a {
        Action::ToggleReviewedNotes if tab == 6 => {
            let reviewed = STATE.with_borrow_mut(|s| {
                s.reviewed_notes = !s.reviewed_notes;
                s.generation += 1;
                s.report = Some(if s.reviewed_notes { "Reviewed recovery" } else { "Field notes" }.into());
                s.reviewed_notes
            });
            if reviewed {
                let body = include_str!(concat!(env!("OUT_DIR"), "/reviewed-recovery.txt")).replace('\n', "\r\n");
                SetWindowTextW(edit, wide(body).as_ptr());
                SetFocus(edit);
            } else {
                show_note_view(hw, None);
                SetFocus(edit);
            }
        }
        Action::ToggleReviewedNotes => {}
        Action::Note(delta) => show_note(hw, delta),
        Action::Tab(i) => {
            ShowWindow(edit, SW_HIDE);
            STATE.with_borrow_mut(|s| {
                s.tab = i;
                s.reviewed_notes = false;
                s.report = None;
                s.generation += 1;
            });
            if i == 1 {
                browse(hw, None)
            } else if i == 5 {
                show_report(hw, "Offline news", || inspect("Offline news"))
            } else if i == 6 {
                STATE.with_borrow_mut(|s| {
                    s.search.clear();
                    s.report = Some("Field notes".into());
                });
                show_note(hw, 0);
                SetFocus(edit);
            } else if i == 0 {
                STATE.with_borrow_mut(|s| s.volumes = volumes())
            }
        }
        Action::Close if STATE.with_borrow(|s| s.reviewed_notes) => {
            act(hw, Action::ToggleReviewedNotes);
        }
        Action::Close => {
            ShowWindow(edit, SW_HIDE);
            STATE.with_borrow_mut(|s| {
                if s.report.is_none() || s.tab >= 5 {
                    s.tab = 0
                }
                s.report = None;
                s.generation += 1;
            });
            SetFocus(hw);
        }
        Action::Up => browse(hw, folder.and_then(|p| p.parent().map(Path::to_owned))),
        Action::Refresh => browse(hw, folder),
        Action::Page(n) => STATE.with_borrow_mut(|s| {
            s.offset = s.offset.saturating_add_signed(n as isize * s.per as isize);
        }),
        Action::Path(p) => {
            if p.is_dir() {
                browse(hw, Some(p))
            } else {
                let title = p.display().to_string();
                show_report(hw, &title, move || {
                    use std::io::Read;
                    let mut b = Vec::new();
                    if let Err(e) =
                        std::fs::File::open(p).and_then(|f| f.take(65537).read_to_end(&mut b))
                    {
                        return e.to_string();
                    }
                    if b.contains(&0) {
                        return "Binary file. Text preview unavailable.".into();
                    }
                    let mut s = String::from_utf8_lossy(&b[..65536.min(b.len())]).into_owned();
                    if b.len() > 65536 {
                        s.push_str("\n\nPreview limited to the first 64 KiB.")
                    }
                    s
                });
            }
        }
        Action::Copy => {
            SendMessageW(edit, 0x00b1, 0, -1);
            SendMessageW(edit, WM_COPY, 0, 0);
            SetFocus(edit);
        }
        Action::Console => launch(hw, system("cmd.exe"), &["/d", "/k", "title INTA Rescue"]),
        Action::Power => {
            let answer=message(hw,"Restart the computer?\n\nYes   Restart\nNo    Shut down\nCancel   Return to Rescue\n\nUnsaved files on the X: RAM drive will be lost.",MB_YESNOCANCEL|MB_DEFBUTTON3|MB_ICONWARNING);
            if answer == IDYES || answer == IDNO {
                launch(
                    hw,
                    system("wpeutil.exe"),
                    &[if answer == IDYES {
                        "Reboot"
                    } else {
                        "Shutdown"
                    }],
                );
            }
        }
        Action::Task(n) => {
            if let Some(&(task, _)) = TASKS[tab].get(n) {
                match task {
                    "File browser" => act(hw, Action::Tab(1)),
                    "Network" => act(hw, Action::Tab(3)),
                    "Task Manager" => launch(hw, system("taskmgr.exe"), &[]),
                    "CrystalDiskInfo" => launch(
                        hw,
                        PathBuf::from(r"X:\INTA\Tools\CrystalDiskInfo\DiskInfo64.exe"),
                        &[],
                    ),
                    "Notepad" => launch(hw, system("notepad.exe"), &[]),
                    "Disk image" => imaging::start(hw),
                    "File manager" => {
                        launch(hw, PathBuf::from(r"X:\INTA\Tools\7zip\7zFM.exe"), &[])
                    }
                    _ => show_report(hw, task, move || inspect(task)),
                }
            }
        }
    }
    InvalidateRect(hw, null(), 0);
}
unsafe extern "system" fn proc_(hw: HWND, m: u32, w: usize, l: isize) -> isize {
    match m {
        WM_ERASEBKGND => return 1,
        WM_CLOSE => act(hw, Action::Power),
        WM_DESTROY => PostQuitMessage(0),
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let target = BeginPaint(hw, &mut ps);
            let mut r: RECT = std::mem::zeroed();
            GetClientRect(hw, &mut r);
            let dc = CreateCompatibleDC(target);
            let bmp = CreateCompatibleBitmap(target, r.right, r.bottom);
            let old = SelectObject(dc, bmp);
            STATE.with_borrow_mut(|s| s.draw(hw, dc, r.right, r.bottom));
            BitBlt(target, 0, 0, r.right, r.bottom, dc, 0, 0, SRCCOPY);
            SelectObject(dc, old);
            DeleteObject(bmp);
            DeleteDC(dc);
            EndPaint(hw, &ps);
        }
        READY => {
            RX.with_borrow(|rx| {
                for (id, result) in rx.as_ref().unwrap().try_iter() {
                    if let Some(edit) = STATE.with_borrow(|s| {
                        (s.generation == id && s.report.is_some()).then_some(s.edit)
                    }) {
                        let report = result
                            .replace("\r\n", "\n")
                            .replace('\n', "\r\n")
                            .replace('\0', " ");
                        SetWindowTextW(edit as HWND, wide(report).as_ptr());
                        SetFocus(edit as HWND);
                    }
                }
            });
        }
        WM_MOUSEMOVE | WM_LBUTTONUP => {
            let (x, y) = (l as i16 as i32, (l >> 16) as i16 as i32);
            let action = STATE.with_borrow_mut(|s| {
                let idx = s
                    .hit
                    .iter()
                    .position(|(r, _)| r.left <= x && x < r.right && r.top <= y && y < r.bottom);
                if s.hover != idx {
                    s.hover = idx;
                    InvalidateRect(hw, null(), 0);
                }
                if m == WM_LBUTTONUP {
                    idx.map(|i| s.hit[i].1.clone())
                } else {
                    None
                }
            });
            if let Some(a) = action {
                act(hw, a)
            }
        }
        WM_MOUSEWHEEL => {
            let k = if (w >> 16) as i16 > 0 { -1 } else { 1 };
            if STATE.with_borrow(|s| s.hit.iter().any(|(_, a)| *a == Action::Page(k))) {
                act(hw, Action::Page(k));
            }
        }
        _ => return DefWindowProcW(hw, m, w, l),
    }
    0
}
unsafe fn key(hw: HWND, k: u16) -> bool {
    let shift = GetKeyState(VK_SHIFT as i32) < 0;
    let a = match k {
        VK_F1..=VK_F7 => Some(Action::Tab((k - VK_F1) as usize)),
        VK_F8 if STATE.with_borrow(|s| s.tab == 6) => Some(Action::ToggleReviewedNotes),
        VK_F10 => Some(Action::Console),
        VK_LEFT | VK_RIGHT if STATE.with_borrow(|s| s.tab == 6 && !s.reviewed_notes) => {
            Some(Action::Note(if k == VK_LEFT { -1 } else { 1 }))
        }
        VK_ESCAPE => Some(Action::Close),
        VK_TAB => {
            SetFocus(hw);
            STATE.with_borrow_mut(|s| {
                let n = s.hit.len();
                if n > 0 {
                    s.focus = Some(if shift {
                        (s.focus.unwrap_or(0) + n - 1) % n
                    } else {
                        s.focus.map_or(0, |i| (i + 1) % n)
                    });
                }
            });
            InvalidateRect(hw, null(), 0);
            return true;
        }
        VK_SPACE if STATE.with_borrow(|s| s.tab == 6 && s.focus.is_none()) => None,
        VK_RETURN | VK_SPACE => {
            STATE.with_borrow(|s| s.focus.and_then(|i| s.hit.get(i)).map(|v| v.1.clone()))
        }
        VK_BACK if STATE.with_borrow(|s| s.tab == 1 && s.report.is_none()) => Some(Action::Up),
        49..=57 if STATE.with_borrow(|s| s.report.is_none()) => Some(Action::Task(k as usize - 49)),
        _ => None,
    };
    if let Some(a) = a {
        act(hw, a);
        true
    } else {
        false
    }
}
fn main() {
    unsafe {
        if !system("wpeutil.exe").exists()
            || !std::env::var("SystemRoot")
                .unwrap_or_default()
                .eq_ignore_ascii_case(r"X:\Windows")
        {
            return;
        }
        let _ = Command::new(system("wpeinit.exe"))
            .creation_flags(0x08000000)
            .status();
        let (tx, rx) = mpsc::channel();
        PIPE.set(tx).unwrap();
        RX.with_borrow_mut(|r| *r = Some(rx));
        let instance = GetModuleHandleW(null());
        let class = wide("INTARescue");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(proc_),
            hInstance: instance,
            lpszClassName: class.as_ptr(),
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..std::mem::zeroed()
        };
        if RegisterClassW(&wc) == 0 {
            return;
        }
        let hw = CreateWindowExW(
            0,
            class.as_ptr(),
            wide("INTA Rescue").as_ptr(),
            WS_POPUP | WS_CLIPCHILDREN,
            0,
            0,
            GetSystemMetrics(SM_CXSCREEN),
            GetSystemMetrics(SM_CYSCREEN),
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if hw.is_null() {
            return;
        }
        let edit = CreateWindowExW(
            0,
            wide("EDIT").as_ptr(),
            null(),
            WS_CHILD
                | WS_VSCROLL
                | ES_MULTILINE as u32
                | ES_READONLY as u32
                | ES_AUTOVSCROLL as u32,
            0,
            0,
            600,
            320,
            hw,
            null_mut(),
            instance,
            null(),
        );
        if edit.is_null() {
            return;
        }
        let f = CreateFontW(
            -17,
            0,
            0,
            0,
            400,
            0,
            0,
            0,
            1,
            0,
            0,
            5,
            49,
            wide("Consolas").as_ptr(),
        );
        SendMessageW(edit, WM_SETFONT, f as usize, 1);
        SendMessageW(edit, 0x00d3, 3, 12 | (12 << 16));
        STATE.with_borrow_mut(|s| {
            s.edit = edit as isize;
            s.volumes = volumes()
        });
        ShowWindow(hw, SW_SHOW);
        SetFocus(hw);
        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            if msg.message == WM_CHAR && STATE.with_borrow(|s| s.tab == 6 && !s.reviewed_notes) {
                if let Some(ch) = char::from_u32(msg.wParam as u32) {
                    if ch == '\u{8}' || !ch.is_control() {
                        STATE.with_borrow_mut(|s| {
                            if ch == '\u{8}' {
                                s.search.pop();
                            } else if s.search.len() < 128 {
                                s.search.push(ch);
                            }
                        });
                        show_note(hw, 0);
                        continue;
                    }
                }
            }
            if (msg.message == WM_KEYDOWN || msg.message == WM_SYSKEYDOWN)
                && key(hw, msg.wParam as u16)
            {
                continue;
            }
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        DeleteObject(f);
    }
}

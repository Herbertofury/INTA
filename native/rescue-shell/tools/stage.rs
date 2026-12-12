//! Private build host only. Inputs come from the local, independently verified asset cache.
use std::{
    env, fs,
    io::{self, Error},
    os::windows::{fs::MetadataExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
};

const SMART_PACKAGE: &str = "896337fcc253220614cf8cdbd5cf2321c5aa326a37a04160a672a281e6104c70";
const CDI_PACKAGE: &str = "1a4cb60b54f721acd878046fd248e911718662450ec843c717d2608a7b5ce4d7";
const SMART: &str = "b5db94e5082c042be44994b7a4fa8f7b5c8e713b2ab1c9a560d8f7a7995ea27d";
const CDI: &str = "125cc96c6f190d8f0f088cf66998713a7a6dff10c6a839377e29aa8a586e2b08";

// Host is Windows 11. Use the standard Windows CNG SHA-256 pseudo handle.
#[link(name = "bcrypt")]
unsafe extern "system" {
    fn BCryptHash(
        alg: usize,
        key: *const u8,
        klen: u32,
        data: *const u8,
        dlen: u32,
        out: *mut u8,
        olen: u32,
    ) -> i32;
}
fn sha(data: &[u8]) -> io::Result<String> {
    let mut digest = [0u8; 32];
    let length = u32::try_from(data.len()).map_err(|_| Error::other("File too large"))?;
    let status = unsafe {
        BCryptHash(
            0x41,
            std::ptr::null(),
            0,
            data.as_ptr(),
            length,
            digest.as_mut_ptr(),
            32,
        )
    };
    if status != 0 {
        return Err(Error::other(format!("CNG SHA-256 failed {status:x}")));
    }
    Ok(digest.iter().map(|byte| format!("{byte:02x}")).collect())
}
fn validate_path(path: &Path) -> io::Result<()> {
    let m = fs::symlink_metadata(path)?;
    if m.file_attributes() & 0x400 != 0 || (!m.is_dir() && !m.is_file()) {
        return Err(Error::other(format!("Unexpected path {}", path.display())));
    }
    Ok(())
}
fn hash(path: &Path) -> io::Result<String> {
    validate_path(path)?;
    if fs::metadata(path)?.len() > 32 * 1024 * 1024 {
        return Err(Error::other("Unexpected file size"));
    }
    sha(&fs::read(path)?)
}
fn pin(path: &Path, expected: &str) -> io::Result<()> {
    if hash(path)? != expected {
        return Err(Error::other(format!(
            "Digest mismatch for {}",
            path.display()
        )));
    }
    Ok(())
}
fn collect(dir: &Path, files: &mut Vec<PathBuf>) -> io::Result<()> {
    validate_path(dir)?;
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        validate_path(&path)?;
        if path.is_dir() {
            collect(&path, files)?;
        } else {
            files.push(path);
        }
    }
    Ok(())
}
fn manifest(dir: &Path) -> io::Result<(String, String)> {
    let mut paths = Vec::new();
    collect(dir, &mut paths)?;
    paths.sort();
    let mut rows = String::new();
    let mut vendor = String::new();
    for path in paths {
        let name = path
            .strip_prefix(dir)
            .unwrap()
            .to_str()
            .ok_or_else(|| Error::other("Invalid Unicode"))?
            .replace('\\', "/");
        if name.chars().any(char::is_control) {
            return Err(Error::other("Unsafe filename"));
        }
        let row = format!("{}  {}\n", hash(&path)?, name);
        if name != "inta-diagnostics.exe" {
            vendor.push_str(&row)
        }
        rows.push_str(&row);
    }
    Ok((rows, sha(vendor.as_bytes())?))
}
fn run(cmd: &mut Command) -> io::Result<()> {
    let status = cmd.creation_flags(0x08000000).status()?;
    if !status.success() {
        return Err(Error::other(format!("Failed with {status}")));
    }
    Ok(())
}
fn build(root: &Path, zip: &Path) -> io::Result<()> {
    let inputs = root.join("inputs");
    let seven = inputs.join("7z2606-x64.exe");
    let smart = inputs.join("smartmontools-7.5.win32-setup.exe");
    let cdi = inputs.join("CrystalDiskInfo9_9_5.zip");
    let payload = root.join("payload");
    validate_path(&inputs)?;
    pin(&smart, SMART_PACKAGE)?;
    pin(&cdi, CDI_PACKAGE)?;
    pin(
        &seven,
        "9b697f65ecc2d9b0152f5ee96d72dde522a7827690349d9307935dacf40f42ec",
    )?;
    if !zip.is_absolute() || !zip.is_file() {
        return Err(Error::other("Supply the trusted absolute 7z.exe path"));
    }
    pin(
        zip,
        "dc0493429fe28136fcb177a0e77c9875cbb3b0bff5f2f8eeba4df302e98cef76",
    )?;
    pin(
        &zip.with_file_name("7z.dll"),
        "500db9eb17f3c21b729ba41dd02ecfe1823da05028c7e4ba129084cc74cc364e",
    )?;
    fs::create_dir(&payload)?;
    run(Command::new(zip)
        .current_dir(&payload)
        .arg("x")
        .arg(&seven)
        .args([
            "-o7zip",
            "7zFM.exe",
            "7zG.exe",
            "7z.exe",
            "7z.dll",
            "License.txt",
            "readme.txt",
            "History.txt",
            "7-zip.chm",
            "Lang/*",
        ]))?;
    run(Command::new(zip)
        .current_dir(&payload)
        .arg("e")
        .arg(&smart)
        .args([
            "-oSmart",
            "bin/smartctl.exe",
            "bin/drivedb.h",
            "doc/COPYING.txt",
            "doc/AUTHORS.txt",
        ]))?;
    run(Command::new(zip)
        .current_dir(&payload)
        .arg("x")
        .arg(&cdi)
        .args([
            "-oCrystalDiskInfo",
            "-x!DiskInfo32.exe",
            "-x!DiskInfoA64.exe",
            "-x!CdiResource/AlertMail*.exe",
            "-x!CdiResource/opus/opusdec.exe",
            "-xr!*.dll",
        ]))?;
    run(Command::new("rustc")
        .args([
            "--edition=2024",
            "-Dwarnings",
            "-Ctarget-feature=+crt-static",
            "-Copt-level=s",
            "-Cpanic=abort",
            "-Cstrip=symbols",
            "-Clink-arg=/DEBUG:NONE",
            "-Clink-arg=/Brepro",
            "-o",
        ])
        .arg(payload.join("inta-diagnostics.exe"))
        .arg("diagnostics.rs"))
}
fn main() -> io::Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    if args.len() < 2 {
        return Err(Error::other(
            "Run stage verify ROOT, stage check ROOT or stage build ROOT PATH_TO_7Z",
        ));
    }
    let root = fs::canonicalize(&args[1])?;
    match args[0].to_str() {
        Some("build") if args.len() == 3 => build(&root, Path::new(&args[2]))?,
        Some("verify" | "check") if args.len() == 2 => (),
        _ => return Err(Error::other("Invalid mode or arguments")),
    }
    let dir = root.join("payload");
    pin(&dir.join("Smart/smartctl.exe"), SMART)?;
    pin(&dir.join("CrystalDiskInfo/DiskInfo64.exe"), CDI)?;
    pin(
        &dir.join("7zip/7zFM.exe"),
        "a12710799d5cb9b3076b86dd0f92d4a503b7062bc3efac62b7f4cb8a74e05931",
    )?;
    let (rows, vendor) = manifest(&dir)?;
    if vendor != "630c12b55d11c95403f7cac4abc3933e6842a4f2e82770c3e877223bea721661" {
        return Err(Error::other(format!("Vendor tree mismatch {vendor}")));
    }
    if !dir.join("inta-diagnostics.exe").is_file() {
        return Err(Error::other("Missing native diagnostics"));
    }
    let manifest_path = root.join("SHA256SUMS");
    if args[0] == "check" {
        if fs::read(&manifest_path)? != rows.as_bytes() {
            return Err(Error::other("Payload changed"));
        }
    } else {
        use std::io::Write;
        fs::File::create_new(&manifest_path)?.write_all(rows.as_bytes())?;
    }
    println!(
        "Verified {} files  SHA256SUMS {}",
        rows.lines().count(),
        sha(rows.as_bytes())?
    );
    Ok(())
}
#[cfg(test)]
mod tests {
    #[test]
    fn sha256_known_answer() {
        assert_eq!(
            super::sha(b"abc").unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}

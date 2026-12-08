//! Read-only Windows PC inventory for local preview and import into INTA.
use std::process::ExitCode;

const HELP: &str = "INTA inventory scanner\n\nRun with --scan to print component models and specifications as JSON.\nUse --scan > inventory.json to save locally. Review the output before importing.\n";

fn main() -> ExitCode {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args.is_empty() || (args.len() == 1 && args[0] == "--help") {
        print!("{HELP}");
        return ExitCode::SUCCESS;
    }
    if args.len() != 1 || args[0] != "--scan" {
        eprint!("{HELP}");
        return ExitCode::FAILURE;
    }
    match scan() {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("Could not read inventory: {err}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(windows)]
fn scan() -> Result<(), Box<dyn std::error::Error>> {
    use std::io::{self, Write};
    use std::path::PathBuf;
    use std::process::Command;

    let root = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows system root unavailable")?);
    if !root.is_absolute() {
        return Err("Windows system root must be absolute".into());
    }
    let powershell = root.join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let source = include_str!("../../customer/assets/windows-inventory.ps1.txt");
    let script = format!("[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n{source}");
    let result = Command::new(powershell)
        .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", &script])
        .output()?;
    if !result.status.success() {
        return Err("Windows did not return the hardware report".into());
    }
    io::stdout().lock().write_all(&result.stdout)?;
    Ok(())
}

#[cfg(not(windows))]
fn scan() -> Result<(), Box<dyn std::error::Error>> {
    Err("This scanner uses Windows CIM".into())
}

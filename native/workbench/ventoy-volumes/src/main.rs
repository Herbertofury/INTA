#[cfg(windows)]
fn main() -> anyhow::Result<()> {
    let devices = inta_ventoy_volumes::candidates()?;
    println!("{}", serde_json::to_string(&devices)?);
    Ok(())
}

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    eprintln!("This helper requires the Windows Storage provider.");
    std::process::ExitCode::FAILURE
}

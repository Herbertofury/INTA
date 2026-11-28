#[cfg(target_os = "linux")]
mod linux;

fn main() {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args == ["--help"] {
        println!(
            "inta-forensics read-image CASE_DIR CASE_RELATIVE_FILE EXIFTOOL_ABS SHA256 [TRUSTED_PERL_LIB_ABS]"
        );
        return;
    }
    #[cfg(target_os = "linux")]
    let result = linux::run(&args);
    #[cfg(not(target_os = "linux"))]
    let result: Result<String, &str> = Err("This candidate is qualified for a Linux host only.");
    match result {
        Ok(json) => println!("{json}"),
        Err(message) => {
            eprintln!("inta-forensics: {message}");
            std::process::exit(2);
        }
    }
}

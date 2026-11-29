#[cfg(target_os = "linux")]
mod linux;
#[cfg(any(target_os = "linux", all(windows, target_arch = "x86_64"), test))]
mod projection;
#[cfg(all(windows, target_arch = "x86_64"))]
mod windows;

fn main() {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args == ["--help"] {
        #[cfg(target_os = "linux")]
        println!(
            "inta-forensics read-image CASE_DIR CASE_RELATIVE_FILE EXIFTOOL_ABS SHA256 [TRUSTED_PERL_LIB_ABS]"
        );
        #[cfg(all(windows, target_arch = "x86_64"))]
        println!(
            "inta-forensics read-image-stdin EXIFTOOL_ABS SHA256 EMPTY_PRIVATE_WORKDIR < image.jpg"
        );
        #[cfg(not(any(target_os = "linux", all(windows, target_arch = "x86_64"))))]
        println!("This adapter supports Linux and Windows x64.");
        return;
    }
    #[cfg(target_os = "linux")]
    let result = linux::run(&args);
    #[cfg(all(windows, target_arch = "x86_64"))]
    let result = windows::run(&args);
    #[cfg(not(any(target_os = "linux", all(windows, target_arch = "x86_64"))))]
    let result: Result<String, &str> = Err("This adapter supports Linux and Windows x64.");
    match result {
        Ok(json) => println!("{json}"),
        Err(message) => {
            eprintln!("inta-forensics: {message}");
            std::process::exit(2);
        }
    }
}

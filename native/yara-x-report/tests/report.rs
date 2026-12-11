use std::{fs, path::Path, process::Command};

use inta_yara_x_report::{Capture, ENGINE_VERSION, Outcome, Unverified, classify};

const EMPTY: &[u8] = br#"{"version":"1.25.0","matches":[]}"#;

fn target() -> &'static Path {
    if cfg!(windows) {
        Path::new(r"C:\INTA\sample.txt")
    } else {
        Path::new("/inta/sample.txt")
    }
}

fn report(rules: &[&str], path: &Path) -> Vec<u8> {
    serde_json::to_vec(&serde_json::json!({
        "version": ENGINE_VERSION,
        "matches": rules.iter().map(|rule| serde_json::json!({"rule":rule,"file":path})).collect::<Vec<_>>()
    })).unwrap()
}

fn classify_exit(code: i32, stdout: &[u8], stderr: &[u8]) -> Outcome {
    classify(
        Capture::Exited {
            code,
            stdout,
            stderr,
        },
        target(),
    )
}

#[test]
fn separates_successful_negative_from_open_failure() {
    assert_eq!(classify_exit(0, EMPTY, b""), Outcome::NoMatchInScannedFile);
    assert_eq!(
        classify_exit(0, EMPTY, b"error: cannot open fixture"),
        Outcome::Unverified(Unverified::ScannerDiagnostics)
    );
    assert_eq!(
        classify_exit(0, &report(&["A"], target()), b"warning: partial scan"),
        Outcome::Unverified(Unverified::ScannerDiagnostics)
    );
}

#[test]
fn preserves_matches_for_the_intended_file_in_report_order() {
    assert_eq!(
        classify_exit(0, &report(&["_match", "Other_2"], target()), b""),
        Outcome::Matched(vec!["_match".into(), "Other_2".into()])
    );
    assert_eq!(
        classify_exit(
            0,
            &report(&["R"], &target().with_file_name("wrong.txt")),
            b""
        ),
        Outcome::Unverified(Unverified::UnexpectedTarget)
    );
    assert_eq!(
        classify(
            Capture::Exited {
                code: 0,
                stdout: EMPTY,
                stderr: b""
            },
            Path::new("sample.txt")
        ),
        Outcome::Unverified(Unverified::UnexpectedTarget)
    );
}

#[test]
fn rejects_schema_errors_version_drift_and_invalid_matches() {
    for bad in [
        &b""[..],
        br#"{"version":"1.25.0"}"#,
        br#"{"version":"1.25.0","matches":null}"#,
        br#"{"version":"1.25.0","matches":[],"count":0}"#,
        br#"{"version":"1.25.0","matches":[]}" trailing"#,
    ] {
        assert_eq!(
            classify_exit(0, bad, b""),
            Outcome::Unverified(Unverified::InvalidReport)
        );
    }
    for rules in [&["bad rule"][..], &["same", "same"][..]] {
        assert_eq!(
            classify_exit(0, &report(rules, target()), b""),
            Outcome::Unverified(Unverified::InvalidReport)
        );
    }
    assert_eq!(
        classify_exit(0, br#"{"version":"1.25.1","matches":[]}"#, b""),
        Outcome::Unverified(Unverified::UnexpectedVersion)
    );
}

#[test]
fn failed_cancelled_and_incomplete_are_not_negative() {
    assert_eq!(
        classify_exit(1, EMPTY, b""),
        Outcome::Unverified(Unverified::FailedExit(1))
    );
    assert_eq!(
        classify(Capture::Cancelled, target()),
        Outcome::Unverified(Unverified::Cancelled)
    );
    assert_eq!(
        classify(Capture::Incomplete, target()),
        Outcome::Unverified(Unverified::IncompleteCapture)
    );
}

#[test]
#[ignore = "requires a digest-verified YARA-X 1.25.0 executable and empty work directory"]
fn pinned_engine_positive_negative_missing_and_bad_rules() {
    let exe = fs::canonicalize(std::env::var_os("INTA_YR_EXE").unwrap()).unwrap();
    let temp = fs::canonicalize(std::env::var_os("INTA_YR_FIXTURE_DIR").unwrap()).unwrap();
    assert!(temp.read_dir().unwrap().next().is_none());
    // Canonicalize the absolute base path for both the invocation and exact comparison.
    let engine_output = Command::new(&exe).arg("--version").output().unwrap();
    assert!(engine_output.status.success() && engine_output.stderr.is_empty());
    assert_eq!(
        String::from_utf8(engine_output.stdout).unwrap().trim(),
        format!("yara-x-cli {ENGINE_VERSION}")
    );
    fs::write(
        temp.join("sample.yar"),
        r#"rule INTA_fixture { strings: $s = "INTA sandbox fixture" condition: $s }"#,
    )
    .unwrap();
    fs::write(temp.join("broken.yar"), "not YARA").unwrap();
    fs::write(temp.join("positive.txt"), "INTA sandbox fixture").unwrap();
    fs::write(temp.join("negative.txt"), "ordinary text").unwrap();

    for (rules, input, code, expected) in [
        (
            "sample.yar",
            "positive.txt",
            0,
            Outcome::Matched(vec!["INTA_fixture".into()]),
        ),
        (
            "sample.yar",
            "negative.txt",
            0,
            Outcome::NoMatchInScannedFile,
        ),
        (
            "sample.yar",
            "missing.txt",
            0,
            Outcome::Unverified(Unverified::ScannerDiagnostics),
        ),
        (
            "broken.yar",
            "negative.txt",
            1,
            Outcome::Unverified(Unverified::FailedExit(1)),
        ),
    ] {
        let output = Command::new(&exe)
            .current_dir(&temp)
            .args(["scan", "--output-format=json", "--", rules, input])
            .output()
            .unwrap();
        assert_eq!(output.status.code(), Some(code), "{input}");
        if input == "missing.txt" {
            let missing: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
            assert_eq!(missing["matches"], serde_json::json!([]));
            assert!(!output.stderr.is_empty());
        }
        let expected_path = temp.join(input);
        #[cfg(windows)]
        let expected_path = {
            let path = expected_path.to_str().unwrap();
            let path = if let Some(unc) = path.strip_prefix(r"\\?\UNC\") {
                format!(r"\\{unc}")
            } else {
                path.strip_prefix(r"\\?\").unwrap_or(path).to_owned()
            };
            std::path::PathBuf::from(path)
        };
        assert_eq!(
            classify(
                Capture::Exited {
                    code,
                    stdout: &output.stdout,
                    stderr: &output.stderr
                },
                &expected_path
            ),
            expected,
            "{input}"
        );
    }
}

#[test]
fn result_contract_agrees_with_workbench_engine_pin() {
    let pins: serde_json::Value =
        serde_json::from_str(include_str!("../../workbench/toolbox/pins.json")).unwrap();
    let pin = pins
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["id"] == "yara-x")
        .unwrap();
    assert_eq!(pin["version"], ENGINE_VERSION);
    assert_eq!(pin["repo"], "VirusTotal/yara-x");
    assert_eq!(pin["tag"], format!("v{ENGINE_VERSION}"));
}

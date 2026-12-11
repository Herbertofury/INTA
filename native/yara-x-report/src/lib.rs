//! Interpret one completed, privately captured YARA-X single-file scan.

use std::{collections::HashSet, path::Path};

use serde::Deserialize;

/// Output format validated with the engine pinned by the INTA toolbox.
/// A new engine pin requires checking its real result and failure controls.
pub const ENGINE_VERSION: &str = "1.25.0";

/// Capture state from the process supervisor, not inferred from JSON.
pub enum Capture<'a> {
    Exited {
        code: i32,
        stdout: &'a [u8],
        stderr: &'a [u8],
    },
    Cancelled,
    Incomplete,
}

/// A match is a rule observation, not a malware verdict.
#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Matched(Vec<String>),
    NoMatchInScannedFile,
    Unverified(Unverified),
}

/// Public-facing reason; never carries raw output or private paths.
#[derive(Debug, PartialEq, Eq)]
pub enum Unverified {
    Cancelled,
    IncompleteCapture,
    FailedExit(i32),
    ScannerDiagnostics,
    InvalidReport,
    UnexpectedVersion,
    UnexpectedTarget,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Report {
    version: String,
    matches: Vec<RuleMatch>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RuleMatch {
    rule: String,
    file: String,
}

/// Interpret complete stdout AND stderr for the exact command
/// `yr scan --output-format=json -- RULES FILE` (one rules file, one input file).
///
/// The caller must verify the binary, stage approved rules and a stable regular
/// input file, and capture the streams separately without filtering. Do not pass
/// directories, alternate scan flags, or truncated output as a completed capture.
/// `expected_report_path` is the exact canonical string YARA-X will report for
/// the staged input (its canonicalizer strips the Windows extended prefix).
/// The empty match array does not contain an input identity; it is only usable
/// for that bound invocation and does not prove the original device is clean.
pub fn classify(capture: Capture<'_>, expected_report_path: &Path) -> Outcome {
    let (stdout, stderr) = match capture {
        Capture::Cancelled => return Outcome::Unverified(Unverified::Cancelled),
        Capture::Incomplete => return Outcome::Unverified(Unverified::IncompleteCapture),
        Capture::Exited {
            code: 0,
            stdout,
            stderr,
        } => (stdout, stderr),
        Capture::Exited { code, .. } => return Outcome::Unverified(Unverified::FailedExit(code)),
    };

    // YARA-X 1.25.0 can emit an empty match array AND exit 0 when the
    // input could not be opened. Even warnings remain unverified rather
    // than guessing which diagnostic lines can be ignored.
    if !stderr.is_empty() {
        return Outcome::Unverified(Unverified::ScannerDiagnostics);
    }
    if !expected_report_path.is_absolute() || expected_report_path.to_str().is_none() {
        return Outcome::Unverified(Unverified::UnexpectedTarget);
    }
    let Ok(Report { version, matches }) = serde_json::from_slice(stdout) else {
        return Outcome::Unverified(Unverified::InvalidReport);
    };
    if version != ENGINE_VERSION {
        return Outcome::Unverified(Unverified::UnexpectedVersion);
    }
    if matches.is_empty() {
        return Outcome::NoMatchInScannedFile;
    }

    let mut seen = HashSet::with_capacity(matches.len());
    for entry in &matches {
        if Some(entry.file.as_str()) != expected_report_path.to_str() {
            return Outcome::Unverified(Unverified::UnexpectedTarget);
        }
        if !valid_rule(&entry.rule) || !seen.insert(entry.rule.as_str()) {
            return Outcome::Unverified(Unverified::InvalidReport);
        }
    }
    Outcome::Matched(matches.into_iter().map(|entry| entry.rule).collect())
}

fn valid_rule(rule: &str) -> bool {
    let mut bytes = rule.bytes();
    bytes
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic() || first == b'_')
        && bytes.all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
}

use serde_json::Value;
use sha2::{Digest, Sha256};
use std::process::Command;

/// Use Cargo's private test scratch, never the operator's profile.
fn run(args: &[&str], success: bool) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_inta-admin-review"))
        .env("LOCALAPPDATA", env!("CARGO_TARGET_TMPDIR"))
        .args(args)
        .output()
        .unwrap();
    assert_eq!(
        output.status.success(),
        success,
        "{}",
        String::from_utf8_lossy(&output.stdout)
    );
    let data: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(data["local"], true);
    assert_eq!(data["schema"], 1);
    data
}

#[test]
fn reopen_review_in_another_process_and_verify_export() {
    let list = run(&["list", "tools", "builtin-scan", "defender-offline"], true);
    let item = list["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["key"] == "tool:defender-offline")
        .unwrap();
    let hash = item["sha256"].as_str().unwrap();
    if item["review"] == true {
        run(&["remove", hash], true);
    }
    assert_eq!(run(&["save", hash], true)["changed"], true);
    assert_eq!(run(&["save", hash], true)["changed"], false);
    let export = run(&["export", "review", "defender-offline"], true);
    let reviewed = export["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["sha256"] == hash)
        .unwrap();
    let bytes = reviewed["snapshot"].as_str().unwrap();
    assert_eq!(format!("{:x}", Sha256::digest(bytes)), hash);
    let snapshot: Value = serde_json::from_str(bytes).unwrap();
    assert_eq!(snapshot["evidence"]["primary"]["id"], "builtin-scan");
    run(&["remove", "unknown"], false);
    assert_eq!(run(&["remove", hash], true)["review"], false);
    run(&["publish", hash], false);
}

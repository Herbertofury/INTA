//! Format the same versioned reviewed artifact as the other INTA surfaces.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fmt::Write as _;

fn string<'a>(v: &'a Value, key: &str) -> Result<&'a str, &'static str> {
    let text = v[key].as_str().ok_or("missing reviewed text")?;
    if text.is_empty() || text.len() > 8_000 || text.chars().any(|c| c.is_control() && c != '\n') {
        return Err("invalid reviewed text");
    }
    Ok(text)
}

fn strings(out: &mut String, doc: &Value, key: &str, label: &str) -> Result<(), &'static str> {
    let lines = doc[key].as_array().ok_or("missing reviewed list")?;
    if lines.is_empty() || lines.len() > 30 {
        return Err("invalid reviewed list");
    }
    writeln!(out, "\n{label}").unwrap();
    for line in lines {
        let line = line.as_str().ok_or("invalid reviewed list item")?;
        if line.is_empty()
            || line.len() > 8_000
            || line.chars().any(|c| c.is_control() && c != '\n')
        {
            return Err("invalid reviewed list item");
        }
        writeln!(out, "• {line}").unwrap();
    }
    Ok(())
}

pub(crate) fn render(raw: &[u8], pin: &str) -> Result<String, &'static str> {
    if raw.is_empty() || raw.len() > 600 * 1024 || pin != format!("{:x}", Sha256::digest(raw)) {
        return Err("reviewed catalog pin mismatch");
    }
    let bundle: Value = serde_json::from_slice(raw).map_err(|_| "invalid reviewed catalog JSON")?;
    if bundle["schemaVersion"] != 1 || bundle["fixId"] != "failing-drive" {
        return Err("unsupported reviewed catalog");
    }
    let latest = string(&bundle, "latest")?;
    let all = bundle["revisions"]
        .as_object()
        .ok_or("missing reviewed revisions")?;
    if all.is_empty() || all.len() > 17 {
        return Err("unsupported reviewed history");
    }
    let mut sorted = Vec::with_capacity(all.len());
    for (id, row) in all {
        if id.len() != 64
            || id.bytes().any(|b| !matches!(b, b'0'..=b'9' | b'a'..=b'f'))
            || row["schemaVersion"] != 1
            || row["actionAuthority"] != "none"
        {
            return Err("unbound or actionable reviewed edition");
        }
        let rev = row["revision"]
            .as_u64()
            .ok_or("invalid reviewed revision")?;
        if !matches!(row["state"].as_str(), Some("active" | "withdrawn")) {
            return Err("invalid reviewed state");
        }
        sorted.push((rev, id.as_str(), row));
    }
    sorted.sort_unstable_by_key(|entry| entry.0);
    for (i, &(rev, _, row)) in sorted.iter().enumerate() {
        if rev != (i + 1) as u64
            || if i == 0 {
                !row["supersedes"].is_null()
            } else {
                row["supersedes"].as_str() != Some(sorted[i - 1].1)
            }
        {
            return Err("noncontinuous reviewed history");
        }
    }
    if sorted.last().map(|entry| entry.1) != Some(latest) {
        return Err("latest reviewed edition is not the head");
    }
    let mut out = String::from("REVIEWED RECOVERY PLAYBOOK\n");
    out.push_str("Bundled offline preview. Later revisions and other products are not checked.\n");
    out.push_str(
        "Read-only guidance. Nothing starts a tool, connects online or repairs a disk here.\n",
    );
    for (rev, id, row) in sorted.into_iter().rev() {
        let doc = &row["playbook"];
        if doc["fixId"] != "failing-drive" {
            return Err("wrong playbook identity");
        }
        let state = if row["state"] == "withdrawn" {
            "withdrawn • read-only"
        } else if id == latest {
            "current in this bundle"
        } else {
            "historical • read-only"
        };
        writeln!(out, "\n\nREVISION {rev} / {state} / {}", &id[..12]).unwrap();
        writeln!(out, "{}", string(doc, "title")?).unwrap();
        writeln!(out, "\nStart here\n{}", string(doc, "startHere")?).unwrap();
        strings(&mut out, doc, "stopIf", "Stop if")?;
        let steps = doc["steps"].as_array().ok_or("missing reviewed steps")?;
        if steps.is_empty() || steps.len() > 30 {
            return Err("invalid reviewed steps");
        }
        writeln!(out, "\nProcedure").unwrap();
        for (i, step) in steps.iter().enumerate() {
            writeln!(
                out,
                "{}. {} [{}]\n{}",
                i + 1,
                string(step, "title")?,
                string(step, "risk")?,
                string(step, "instruction")?
            )
            .unwrap();
            if let Some(required) = step["requires"].as_array().filter(|v| !v.is_empty()) {
                if required.len() > 8 || required.iter().any(|v| v.as_str().is_none()) {
                    return Err("invalid reviewed prerequisites");
                }
                let required: Vec<_> = required.iter().map(|v| v.as_str().unwrap()).collect();
                writeln!(out, "Required before proceeding: {}", required.join(", ")).unwrap();
            }
        }
        let branches = doc["branches"]
            .as_array()
            .ok_or("missing reviewed branches")?;
        if branches.is_empty() || branches.len() > 30 {
            return Err("invalid reviewed branches");
        }
        writeln!(out, "\nDecisions").unwrap();
        for branch in branches {
            writeln!(
                out,
                "If {} — {} (next: {})",
                string(branch, "when")?,
                string(branch, "action")?,
                string(branch, "nextStep")?
            )
            .unwrap();
        }
        strings(&mut out, doc, "verification", "Verify separately")?;
        writeln!(out, "\nFallback\n{}", string(doc, "fallback")?).unwrap();
        writeln!(
            out,
            "\nReviewed source: {}",
            string(&doc["provenance"], "jobUri")?
        )
        .unwrap();
        if state == "current in this bundle" {
            writeln!(
                out,
                "Tool documentation links are not offered by this graphical read-only preview."
            )
            .unwrap();
        }
    }
    Ok(out)
}

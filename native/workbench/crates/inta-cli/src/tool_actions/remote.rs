//! User-directed, local-only connection directory. No discovery or stored credentials.
use super::{check_pe, host, tenant_url};
use anyhow::{Context, Result, bail, ensure};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{net::Ipv4Addr, path::PathBuf};
use windows_sys::Win32::UI::Shell::{FOLDERID_ProgramFiles, FOLDERID_ProgramFilesX86};

#[derive(Serialize)]
struct Provider {
    id: &'static str,
    label: &'static str,
    hint: &'static str,
    help: &'static str,
    #[serde(skip)]
    executable: Option<&'static str>,
}

const PROVIDERS: &[Provider] = &[
    Provider {
        id: "rdp",
        label: "Windows Remote Desktop",
        hint: "Host or IPv4 address, optional :port",
        help: "https://learn.microsoft.com/windows-server/administration/windows-commands/mstsc",
        executable: Some(r"mstsc.exe"),
    },
    Provider {
        id: "rustdesk",
        label: "RustDesk",
        hint: "Numeric device ID",
        help: "https://rustdesk.com/docs/en/client/",
        executable: Some(r"RustDesk\rustdesk.exe"),
    },
    Provider {
        id: "teamviewer",
        label: "TeamViewer",
        hint: "Numeric partner ID",
        help: "https://www.teamviewer.com/",
        executable: Some(r"TeamViewer\TeamViewer.exe"),
    },
    Provider {
        id: "parsec",
        label: "Parsec",
        hint: "Peer ID from the Computers tab",
        help: "https://support.parsec.app/hc/en-us/articles/32381836182932-Run-Parsec-App-From-Command-Line",
        executable: Some(r"Parsec\parsecd.exe"),
    },
    Provider {
        id: "radmin",
        label: "Radmin Viewer",
        hint: "Host or IPv4 address, optional :port",
        help: "https://www.radmin.com/",
        executable: Some(r"Radmin Viewer 3\Radmin.exe"),
    },
    Provider {
        id: "chrome",
        label: "Chrome Remote Desktop",
        hint: "Choose your PC in the Google access portal",
        help: "https://support.google.com/chrome/answer/1649523",
        executable: None,
    },
    Provider {
        id: "meshcentral",
        label: "MeshCentral",
        hint: "HTTPS console origin, e.g. https://desk.example.org",
        help: "https://meshcentral.com/",
        executable: None,
    },
    Provider {
        id: "winrm",
        label: "PowerShell over HTTPS",
        hint: "Host or IPv4 address with a trusted WinRM certificate",
        help: "https://learn.microsoft.com/powershell/module/microsoft.powershell.core/enter-pssession",
        executable: Some(r"WindowsPowerShell\v1.0\powershell.exe"),
    },
];

fn provider(key: &str) -> Result<&'static Provider> {
    PROVIDERS
        .iter()
        .find(|p| p.id == key)
        .context("Unknown remote access provider")
}
fn executable(p: &Provider) -> Option<PathBuf> {
    let path = p.executable?;
    if matches!(p.id, "rdp" | "winrm") {
        return Some(host::windows().ok()?.join("System32").join(path)).filter(|f| f.is_file());
    }
    [FOLDERID_ProgramFiles, FOLDERID_ProgramFilesX86]
        .iter()
        .filter_map(host::known)
        .map(|root| root.join(path))
        .find(|f| f.is_file())
}

fn label(s: &str, optional: bool) -> Result<()> {
    let unsafe_char = |c: char| {
        c.is_control()
            || matches!(c, '\u{200B}'..='\u{200F}' | '\u{2028}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
    };
    ensure!(
        (optional || !s.is_empty())
            && s.trim() == s
            && s.chars().count() <= 80
            && !s.chars().any(unsafe_char),
        "Use a short computer name and optional group without control characters"
    );
    Ok(())
}
fn address(s: &str, allow_port: bool) -> Result<()> {
    let host = if let Some((h, p)) = s.split_once(':') {
        ensure!(
            allow_port
                && p.bytes().all(|b| b.is_ascii_digit())
                && p.parse::<u16>().is_ok_and(|n| n != 0),
            "Invalid port for this provider"
        );
        h
    } else {
        s
    };
    ensure!(
        host.len() <= 253
            && host.split('.').all(|part| !part.is_empty()
                && part.len() <= 63
                && !part.starts_with('-')
                && !part.ends_with('-')
                && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')),
        "Enter a host name or an IPv4 address"
    );
    if host.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        let ip = host
            .parse::<Ipv4Addr>()
            .context("Enter all four parts of the IPv4 address")?;
        ensure!(
            !ip.is_unspecified() && !ip.is_multicast() && !ip.is_broadcast(),
            "Choose a single computer address"
        );
    }
    Ok(())
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Route {
    provider: String,
    target: String,
}

impl Route {
    fn validate(&self) -> Result<()> {
        let t = self.target.as_str();
        match self.provider.as_str() {
            "rdp" | "radmin" => address(t, true)?,
            "winrm" => address(t, false)?,
            "rustdesk" | "teamviewer" => ensure!(
                (6..=16).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_digit()),
                "Enter the numeric device ID without spaces"
            ),
            "parsec" => ensure!(
                (1..=128).contains(&t.len())
                    && t.bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b)),
                "Enter a Parsec peer ID without a URL or password"
            ),
            "meshcentral" => {
                tenant_url(t)?;
                let origin = t.strip_prefix("https://").context("Use HTTPS")?;
                address(origin.strip_suffix('/').unwrap_or(origin), true)?;
            }
            "chrome" => ensure!(t == "access", "Use access for the Google device picker"),
            _ => bail!("Unsupported provider"),
        }
        Ok(())
    }

    fn plan(&self) -> Result<Value> {
        self.validate()?;
        let p = provider(&self.provider)?;
        let t = &self.target;
        let args = match p.id {
            "rdp" => format!("/v:{t} /prompt"),
            "rustdesk" => format!("--connect {t}"),
            "teamviewer" => format!("-i {t}"),
            "parsec" => format!("peer_id={t}"),
            "radmin" => format!("/connect:{t}"),
            "winrm" => format!(
                r#"-NoLogo -NoProfile -NoExit -Command "try {{ Enter-PSSession -ComputerName '{t}' -UseSSL -Credential (Get-Credential -ErrorAction Stop) -ErrorAction Stop }} catch {{ Write-Error $_; exit 1 }}""#
            ),
            "chrome" => return Ok(json!({"portal":"https://remotedesktop.google.com/access"})),
            "meshcentral" => return Ok(json!({"portal":t})),
            _ => bail!("Unsupported client"),
        };
        Ok(json!({"path":executable(p),"arguments":args}))
    }

    fn launch(&self, plan: &Value) -> Result<Value> {
        if let Some(url) = plan["portal"].as_str() {
            return host::shell(std::ffi::OsStr::new(url), "", None);
        }
        let path = PathBuf::from(
            plan["path"]
                .as_str()
                .context("Install the client from its official site and refresh the directory")?,
        );
        let mut held = host::Held::open(&path)?;
        check_pe(&mut held.file)?;
        let args = plan["arguments"]
            .as_str()
            .context("Missing client arguments")?;
        if self.provider == "winrm" {
            host::independent_console(
                &path,
                args,
                path.parent().context("Missing PowerShell folder")?,
            )
        } else {
            host::shell(path.as_os_str(), args, path.parent())
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Computer {
    name: String,
    group: String,
    routes: Vec<Route>,
}

impl Computer {
    fn validate(&self) -> Result<()> {
        label(&self.name, false)?;
        label(&self.group, true)?;
        ensure!(
            !self.routes.is_empty() && self.routes.len() <= PROVIDERS.len(),
            "Choose at least one connection method"
        );
        for (i, route) in self.routes.iter().enumerate() {
            route.validate()?;
            ensure!(
                self.routes[..i]
                    .iter()
                    .all(|other| other.provider != route.provider),
                "Save each provider once per computer"
            );
        }
        Ok(())
    }
}

fn record(id: &str, data: &str) -> Result<Value> {
    uuid::Uuid::parse_str(id)?;
    let pc: Computer = serde_json::from_str(data)?;
    pc.validate()?;
    let mut v = serde_json::to_value(pc)?;
    v["id"] = json!(id);
    v["revision"] = json!(format!("{:x}", Sha256::digest(data.as_bytes())));
    Ok(v)
}

fn lookup(c: &Connection, id: &str, revision: &str) -> Result<(String, Value)> {
    let data: String = c
        .query_row("SELECT payload FROM remote_pcs WHERE id=?", [id], |row| {
            row.get(0)
        })
        .context("Computer unavailable. Refresh the directory.")?;
    let v = record(id, &data)?;
    ensure!(
        v["revision"] == revision,
        "This computer has changed. Refresh and review it before continuing."
    );
    Ok((data, v))
}

pub(crate) fn command(c: &Connection, args: &[&str]) -> Result<Value> {
    c.execute_batch("CREATE TABLE IF NOT EXISTS remote_pcs(id TEXT PRIMARY KEY NOT NULL,payload TEXT NOT NULL);")?;
    match args {
        ["list"] => {
            let mut q = c.prepare("SELECT id,payload FROM remote_pcs ORDER BY rowid DESC")?;
            let mut rows = q.query([])?;
            let mut pcs = Vec::new();
            while let Some(row) = rows.next()? {
                pcs.push(record(
                    &row.get::<_, String>(0)?,
                    &row.get::<_, String>(1)?,
                )?);
            }
            let providers = PROVIDERS
                .iter()
                .map(|p| {
                    let mut v = json!(p);
                    v["available"] = json!(p.executable.is_none() || executable(p).is_some());
                    v["portal"] = json!(p.executable.is_none());
                    v
                })
                .collect::<Vec<_>>();
            Ok(json!({"computers":pcs,"providers":providers}))
        }
        ["save", id, rev, name, group, pairs @ .., "--approve"] => {
            let (routes, unmatched) = pairs.as_chunks::<2>();
            ensure!(unmatched.is_empty(), "Provide pairs of provider and target");
            let computer = Computer {
                name: name.to_string(),
                group: group.to_string(),
                routes: routes
                    .iter()
                    .map(|[provider, target]| Route {
                        provider: provider.to_string(),
                        target: target.to_string(),
                    })
                    .collect(),
            };
            computer.validate()?;
            let data = serde_json::to_string(&computer)?;
            crate::audited(c, "remote/save", || {
                if *id == "new" {
                    ensure!(*rev == "-", "New computers require a blank revision");
                    let key = uuid::Uuid::new_v4().to_string();
                    c.execute("INSERT INTO remote_pcs VALUES(?,?)", params![key, data])?;
                    return record(&key, &data);
                }
                let (previous, _) = lookup(c, id, rev)?;
                ensure!(
                    c.execute(
                        "UPDATE remote_pcs SET payload=? WHERE id=? AND payload=?",
                        params![data, id, previous]
                    )? == 1,
                    "The record changed. Reload and try again."
                );
                record(id, &data)
            })
        }
        ["remove", id, rev, "--approve"] => crate::audited(c, "remote/remove", || {
            let (old, _) = lookup(c, id, rev)?;
            ensure!(
                c.execute(
                    "DELETE FROM remote_pcs WHERE id=? AND payload=?",
                    params![id, old]
                )? == 1,
                "The record changed. Reload and try again."
            );
            Ok(json!({"state":"removed"}))
        }),
        [verb, id, rev, key, flags @ ..]
            if (*verb == "plan" && flags.is_empty())
                || (*verb == "connect" && *flags == ["--approve"]) =>
        {
            let (data, _) = lookup(c, id, rev)?;
            let pc: Computer = serde_json::from_str(&data)?;
            let route = pc
                .routes
                .iter()
                .find(|route| route.provider == *key)
                .context("No saved connection for this provider")?;
            let plan = route.plan()?;
            if *verb == "plan" {
                return Ok(plan);
            }
            crate::audited(c, &format!("remote/open/{key}"), || route.launch(&plan))
        }
        _ => bail!(
            "Use remote list, save, remove, plan or connect. Changes and launches require --approve."
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn directory() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(
            "CREATE TABLE events(seq INTEGER PRIMARY KEY,at TEXT,operation TEXT,state TEXT);",
        )
        .unwrap();
        c
    }

    fn plan(provider: &str, target: &str) -> Result<Value> {
        Route {
            provider: provider.into(),
            target: target.into(),
        }
        .plan()
    }

    #[test]
    fn launch_plans_use_fixed_clients_and_never_include_credentials() {
        for (provider, target, arguments) in [
            ("rdp", "desk.example:443", "/v:desk.example:443 /prompt"),
            ("rustdesk", "123456789", "--connect 123456789"),
            ("teamviewer", "123456789", "-i 123456789"),
            ("parsec", "my_peer-1", "peer_id=my_peer-1"),
            ("radmin", "192.0.2.24:4899", "/connect:192.0.2.24:4899"),
        ] {
            let v = plan(provider, target).unwrap();
            assert_eq!(v["arguments"], arguments);
            if let Some(path) = v["path"].as_str() {
                let mut image = host::Held::open(std::path::Path::new(path)).unwrap();
                check_pe(&mut image.file).unwrap();
            }
        }
        let winrm = plan("winrm", "192.0.2.19").unwrap();
        let line = winrm["arguments"].as_str().unwrap();
        assert!(line.contains("-ComputerName '192.0.2.19' -UseSSL -Credential (Get-Credential"));
        assert!(line.contains("-NoProfile") && !line.contains("TrustedHosts"));
        assert_eq!(
            plan("chrome", "access").unwrap()["portal"],
            "https://remotedesktop.google.com/access"
        );
        assert_eq!(
            plan("meshcentral", "https://desk.example:8443/").unwrap()["portal"],
            "https://desk.example:8443/"
        );
    }

    #[test]
    fn rejects_injected_flags_commands_credentials_and_ambiguous_hosts() {
        for (k, t) in [
            ("winrm", "computer'; whoami; '"),
            ("winrm", "test:5985"),
            ("winrm", "*"),
            ("rdp", "machine /admin"),
            ("rdp", "256.0.2.1"),
            ("rdp", "10.1"),
            ("rdp", "machine:65536"),
            ("radmin", "machine /stop"),
            ("parsec", "xyz:secret"),
            ("teamviewer", "123456 -p x"),
            ("rustdesk", "123456 --password x"),
            ("chrome", "https://other.example"),
            ("meshcentral", "https://u:pass@host.example"),
            ("meshcentral", "http://host.example"),
            ("meshcentral", "https://host.example/path"),
            ("meshcentral", "https://host.example?token=s"),
            ("meshcentral", "https://host.example/#foo"),
            ("shell", "test"),
        ] {
            assert!(plan(k, t).is_err(), "{k} accepted {t}");
        }
    }

    #[test]
    fn local_edits_preserve_routes_and_refuse_stale_actions() {
        let c = directory();
        let add = [
            "save",
            "new",
            "-",
            "Front desk",
            "Example",
            "rdp",
            "desk.local",
            "chrome",
            "access",
            "--approve",
        ];
        assert!(command(&c, &add[..add.len() - 1]).is_err());
        let saved = command(&c, &add).unwrap();
        let id = saved["id"].as_str().unwrap();
        let rev = saved["revision"].as_str().unwrap();
        assert_eq!(command(&c, &["list"]).unwrap()["computers"][0], saved);
        assert!(command(&c, &["connect", id, rev, "chrome"]).is_err());
        assert!(command(&c, &["plan", id, rev, "chrome"]).is_ok());
        assert!(command(&c, &["plan", id, rev, "winrm"]).is_err());
        let edited = command(
            &c,
            &[
                "save",
                id,
                rev,
                "Office",
                "",
                "rdp",
                "pc.example",
                "--approve",
            ],
        )
        .unwrap();
        assert!(command(&c, &["plan", id, rev, "rdp"]).is_err());
        assert!(command(&c, &["remove", id, rev, "--approve"]).is_err());
        command(
            &c,
            &[
                "remove",
                id,
                edited["revision"].as_str().unwrap(),
                "--approve",
            ],
        )
        .unwrap();
        assert_eq!(command(&c, &["list"]).unwrap()["computers"], json!([]));
        let history = crate::db::history(&c).unwrap().to_string();
        assert!(!history.contains("pc.example") && !history.contains("desk.local"));
    }

    #[test]
    fn malformed_profiles_are_never_saved_or_sent_to_clients() {
        let c = directory();
        for a in [
            &["save", "new", "-", "Desk", "", "--approve"][..],
            &[
                "save",
                "new",
                "-",
                "Desk",
                "",
                "rdp",
                "a",
                "rdp",
                "b",
                "--approve",
            ],
            &[
                "save",
                "new",
                "-",
                "Desk\nfake",
                "",
                "rdp",
                "a",
                "--approve",
            ],
            &["save", "new", "-", "Desk", "", "chrome", "--approve"],
        ] {
            assert!(command(&c, a).is_err());
        }
        assert_eq!(command(&c, &["list"]).unwrap()["computers"], json!([]));
    }
}

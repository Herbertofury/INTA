# Windows Firewall profile observation (local only)

Run `inta-agent --firewall-active-profiles` explicitly for one JSON report.
This subcommand returns before the agent starts its listener. It accepts no
options, paths, targets, or interactive input. Run it as the current user; it
does not request elevation. Exit 0 means a diagnostic report was emitted, not
that firewall values were available. Extra arguments are rejected with exit 2.

The report contains exactly Domain, Private and Public profile settings, a
source marker and a nullable UTC sampling time, with no account, device,
interface or rule identifiers. An `enabled` value of `null` is unknown, not off.
The corresponding evidence explains what could be learned. Missing, duplicated
or malformed rows invalidate the snapshot. No fallback guesses from the
persistent store or registry. A snapshot at least one minute old, or dated in
the future when reviewed, is no longer current. Read again on demand.

The provider uses Windows' installed NetSecurity module and the documented
[Get-NetFirewallProfile -PolicyStore ActiveStore](https://learn.microsoft.com/en-us/powershell/module/netsecurity/get-netfirewallprofile)
getter. Microsoft distinguishes ActiveStore, the policy actually in effect on
the local machine, from PersistentStore, the default local persistent policy.
[Profile Enabled](https://learn.microsoft.com/en-us/powershell/module/netsecurity/set-netfirewallprofile#-enabled)
describes what happens **when that profile is active**. The report therefore
does not say which profile is currently in use, that interfaces or traffic
are protected, or that the observed settings comply with an expected policy.
No finding, severity, recipe, approval, or remediation is produced.

The subprocess can only run the built-in getter, through the system Windows
PowerShell, with no profiles or user-supplied script. No network requests,
listener, or writes are part of this operation. Its output is consumed with
a fixed buffer and deadline; provider diagnostics are never returned verbatim.

Synthetic contract tests (do not invoke the Windows provider):

```sh
dotnet run --project tests/INTA.FirewallProfiles.Proof
```

An authorized disposable Windows bench is needed to verify the live output
against the native ActiveStore query and confirm provider availability on each
supported edition.

The reconnect pull request workflow executes the real Local Agent CLI on Linux
and on a disposable GitHub-hosted Windows runner. Linux verifies unsupported
and invalid-argument results while aborting IPv4/IPv6 socket, bind and listen
calls. Windows independently reads effective and persistent profile values
before and after. It also compares the official
[INetFwPolicy2 FirewallEnabled getter](https://learn.microsoft.com/en-us/windows/win32/api/netfw/nf-netfw-inetfwpolicy2-get_firewallenabled)
where the two stores agree on a concrete value; Microsoft defines that COM
property as local policy, which may differ from effective policy. Unresolved
values are not coerced to false. The proof checks that profile values and
Local Agent data did not change, and prints verdicts and counts only.

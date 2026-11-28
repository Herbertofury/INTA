# Security Checkup: synthetic presentation fixture

Run the shared presentation proof from the repository root:

```
dotnet run --project tests/INTA.SecurityCheckup.Presentation.Proof
```

On Windows with .NET 10, open the optional native sample from the same project:

```
dotnet run --project tests/INTA.SecurityCheckup.Presentation.Proof -p:FixtureUi=true
```

Try **Preview Fix All**, select **Second report of the same setting** and use
**Preview Fix One**, then try an excluded finding. Switch the synthetic dataset
to **Exclusions only** and **No findings** to see the different empty states.
The numbered step in a merged row does not add another action.

The window feeds only built-in, fixed-date test records to the existing draft
planner. It takes no device observations or external inputs. It displays no
approval payload, does not save/dispatch a plan, never runs a scan or repair,
and is not included in the shipping Desktop, Mobile or release workflows.

The reconnect pull request workflow runs the presentation contract on Windows
and Linux, then shows the native fixture on the Windows runner and exercises its
real control events. On Windows, run the same native smoke executable with:

```
dotnet run --project tests/INTA.SecurityCheckup.Presentation.Proof -p:FixtureUi=true -p:FixtureSmoke=true
```

It checks the initial bulk view, exact selection and button clicks, exclusion
reasons, and the zero-findings controls. The hosted launcher limits runtime
to 30 seconds; this smoke checks WinForms behavior, not external pointer or
accessibility-tool interaction. It produces no release artifact.

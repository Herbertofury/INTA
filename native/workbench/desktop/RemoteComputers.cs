using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;

namespace Inta.Desktop
{
    internal sealed partial class Workspace
    {
        private TextBox remoteSearch;
        private TextBlock remoteError;
        private StackPanel remoteResults;
        private Dictionary<string, object>[] remoteComputers;
        private Dictionary<string, Dictionary<string, object>> remoteProviders;
        private string remoteFilter = "";
        private int remoteLimit;
        private bool remoteBusy;

        private async Task LoadRemotePage(CancellationToken token)
        {
            var result = Json.Object(await core.Read(new[] { "remote", "list" }, token));
            if (token.IsCancellationRequested) return;
            remoteProviders = Json.Array(Json.Get(result, "providers")).Select(Json.Object)
                .ToDictionary(row => Json.Text(row, "id"));
            remoteComputers = Json.Array(Json.Get(result, "computers")).Select(Json.Object).ToArray();
            ShowRemoteDirectory();
        }

        private static TextBox RemoteField(Panel panel, string title, string value, int maxLength)
        {
            var input = new TextBox { Text = value, MaxLength = maxLength, MinHeight = 32 };
            AutomationProperties.SetName(input, title);
            DeskControl(panel, title, input);
            return input;
        }

        private static IEnumerable<Dictionary<string, object>> RemoteRoutes(Dictionary<string, object> pc)
        {
            return Json.Array(Json.Get(pc, "routes")).Select(Json.Object);
        }

        private void ShowRemoteDirectory()
        {
            ResetDetail();
            var header = new StackPanel { Margin = new Thickness(16, 12, 16, 10) };
            header.Children.Add(DeskText("Local address book", "Text", 20, true));
            header.Children.Add(DeskText("Sign in through each provider. Saved PCs stay local. INTA only contacts a computer when you choose to connect.", "Muted", 14, false));
            var hero = DeskCard(header);
            hero.BorderThickness = new Thickness(2, 0, 0, 0);
            hero.SetResourceReference(Border.BorderBrushProperty, "Accent");
            detail.Children.Add(hero);
            var controls = new WrapPanel { Margin = new Thickness(0, 5, 0, 5) };
            remoteSearch = RemoteField(controls, "Search PCs, groups and providers", remoteFilter, 128);
            remoteSearch.Width = 225;
            remoteSearch.TextChanged += delegate {
                remoteFilter = remoteSearch.Text;
                remoteLimit = 20;
                RenderRemoteRows();
            };
            var create = Action(controls, "Add a PC", delegate { EditRemote(null); });
            create.VerticalAlignment = VerticalAlignment.Bottom;
            create.SetResourceReference(Button.ForegroundProperty, "Accent");
            create.SetResourceReference(Button.BorderBrushProperty, "Accent");
            Action(controls, "Refresh clients", RefreshPage).VerticalAlignment = VerticalAlignment.Bottom;
            detail.Children.Add(controls);
            AddRemoteError();
            remoteResults = new StackPanel();
            detail.Children.Add(remoteResults);
            remoteLimit = 20;
            RenderRemoteRows();
        }

        private void RenderRemoteRows()
        {
            string query = remoteFilter.Trim();
            var rows = remoteComputers.Where(pc => new[] { Json.Text(pc,"name"), Json.Text(pc,"group") }
                .Concat(RemoteRoutes(pc).Select(r => Json.Text(r,"target") + " " + Json.Text(remoteProviders[Json.Text(r,"provider")],"label")))
                .Any(field => field.IndexOf(query, StringComparison.CurrentCultureIgnoreCase) >= 0))
                .OrderBy(pc => Json.Text(pc, "group"), StringComparer.CurrentCultureIgnoreCase)
                .ThenBy(pc => Json.Text(pc, "name"), StringComparer.CurrentCultureIgnoreCase).ToArray();
            count.Text = rows.Length + (rows.Length == 1 ? " computer" : " computers");
            remoteResults.Children.Clear();
            if (rows.Length == 0)
            {
                remoteResults.Children.Add(DeskText(remoteComputers.Length == 0 ? "Add your first computer" : "No matching computers", "Text", 18, true));
                remoteResults.Children.Add(DeskText(remoteComputers.Length == 0
                    ? "Give it a name, group it by client or site and save one or more ways to connect."
                    : "Try a different name, group, host or provider.", "Muted", 14, false));
            }
            foreach (var pc in rows.Take(remoteLimit))
            {
                var body = new StackPanel { Margin = new Thickness(15, 12, 10, 6) };
                var title = new DockPanel();
                var edit = new WrapPanel();
                var button = Action(edit, "Edit", delegate { EditRemote(pc); });
                AutomationProperties.SetName(button, "Edit " + Json.Text(pc, "name"));
                DockPanel.SetDock(edit, Dock.Right);
                title.Children.Add(edit);
                var symbol = DeskText("\uE7F4", "Accent", 22, false);
                symbol.FontFamily = new System.Windows.Media.FontFamily("Segoe MDL2 Assets");
                symbol.HorizontalAlignment = HorizontalAlignment.Center;
                symbol.VerticalAlignment = VerticalAlignment.Center;
                symbol.Margin = new Thickness(0);
                var badge = new Border { Child = symbol, Width = 44, Height = 44, CornerRadius = new CornerRadius(10),
                    Margin = new Thickness(0, 0, 12, 6), VerticalAlignment = VerticalAlignment.Top };
                badge.SetResourceReference(Border.BackgroundProperty, "Select");
                DockPanel.SetDock(badge, Dock.Left);
                title.Children.Add(badge);
                var names = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
                string group = Json.Text(pc, "group");
                if (group != "") names.Children.Add(DeskText(group, "Accent", 12, true));
                names.Children.Add(DeskText(Json.Text(pc, "name"), "Text", 18, true));
                title.Children.Add(names);
                body.Children.Add(title);
                foreach (var route in RemoteRoutes(pc))
                {
                    string key = Json.Text(route, "provider");
                    var provider = remoteProviders[key];
                    string name = Json.Text(provider, "label");
                    bool installed = (bool)Json.Get(provider,"available");
                    bool portal = (bool)Json.Get(provider,"portal");
                    var line = new DockPanel { Margin = new Thickness(0, 9, 0, 0) };
                    var actions = new WrapPanel();
                    string verb = !installed ? "Get client" : portal ? "Open portal" : key == "winrm" ? "Open console" : "Connect";
                    var launch = Action(actions, verb, delegate {
                        if (!installed) OpenWeb(new Uri(Json.Text(provider, "help")));
                        else RemoteRequest(new[] { "remote", "connect", Json.Text(pc, "id"), Json.Text(pc, "revision"), key, "--approve" });
                    });
                    launch.MinWidth = 112;
                    launch.SetResourceReference(Button.ForegroundProperty, installed ? "Accent" : "Muted");
                    AutomationProperties.SetName(launch, verb + " · " + name + " · " + Json.Text(pc, "name"));
                    DockPanel.SetDock(actions, Dock.Right);
                    line.Children.Add(actions);
                    var caption = new StackPanel { Margin = new Thickness(0, 0, 9, 0) };
                    caption.Children.Add(DeskText(name, "Text", 14, true));
                    string target = key == "chrome" ? "Choose a computer in Google" : Json.Text(route, "target");
                    if (!installed) target += "   ·   Client not found in Program Files";
                    if (key == "winrm") target += "   ·   Opens an interactive Windows PowerShell session";
                    caption.Children.Add(DeskText(target, "Muted", 13, false));
                    line.Children.Add(caption);
                    var separator = new Border { Child = line, BorderThickness = new Thickness(0, 1, 0, 0), Margin = new Thickness(0, 3, 0, 0) };
                    separator.SetResourceReference(Border.BorderBrushProperty, "Border");
                    body.Children.Add(separator);
                }
                remoteResults.Children.Add(DeskCard(body));
            }
            if (rows.Length > remoteLimit)
            {
                var more = new WrapPanel();
                Action(more, "Show more computers", delegate { remoteLimit += 20; RenderRemoteRows(); });
                remoteResults.Children.Add(more);
            }
            Status("Local directory · Use only with the computer owner's authorization.");
        }

        private void EditRemote(Dictionary<string, object> pc)
        {
            ResetDetail();
            remoteSearch = null;
            count.Text = "";
            Title(pc == null ? "Add a computer" : "Edit computer");
            Note("Save only computers you have permission to access. Keep passwords, PINs and access codes in the client.");
            var fields = new WrapPanel();
            var name = RemoteField(fields, "Computer name", pc == null ? "" : Json.Text(pc, "name"), 80);
            var group = RemoteField(fields, "Client or group (optional)", pc == null ? "" : Json.Text(pc, "group"), 80);
            name.Width = group.Width = 207;
            detail.Children.Add(fields);
            var rows = new StackPanel();
            var routes = new Dictionary<string, TextBox>();
            var available = remoteProviders.Values.ToArray();
            var addRow = new WrapPanel { Margin = new Thickness(0, 6, 0, 5) };
            var method = DeskSelector(addRow, "Connection method", available.Select(p => Json.Text(p, "label")), 0);
            method.MinWidth = 220;
            Action<string,string> add = delegate(string key, string target) {
                if (routes.ContainsKey(key)) { RemoteError("This method is already listed."); return; }
                remoteError.Visibility = Visibility.Collapsed;
                var p = remoteProviders[key];
                var body = new StackPanel { Margin = new Thickness(13, 10, 6, 6) };
                var card = DeskCard(body);
                var title = new DockPanel();
                var remove = new WrapPanel();
                var discard = Action(remove, "Remove method", delegate { rows.Children.Remove(card); routes.Remove(key); });
                AutomationProperties.SetName(discard, "Remove " + Json.Text(p,"label"));
                DockPanel.SetDock(remove, Dock.Right);
                title.Children.Add(remove);
                title.Children.Add(DeskText(Json.Text(p,"label"), "Accent", 15, true));
                body.Children.Add(title);
                if (key == "chrome")
                {
                    routes.Add(key, null);
                    body.Children.Add(DeskText(Json.Text(p,"hint"), "Muted", 13, false));
                }
                else
                    routes.Add(key, RemoteField(body, Json.Text(p,"hint"), target, 260));
                if (!(bool)Json.Get(p, "available"))
                    body.Children.Add(DeskText("You can save this method now and install the Windows client later.", "Muted", 13, false));
                rows.Children.Add(card);
                Status("Review the target before saving. No connection will be started.");
            };
            Action(addRow, "Add method", delegate { add(Json.Text(available[method.SelectedIndex], "id"), ""); }).VerticalAlignment = VerticalAlignment.Bottom;
            detail.Children.Add(addRow);
            detail.Children.Add(rows);
            AddRemoteError();
            if (pc != null)
                foreach (var r in RemoteRoutes(pc)) add(Json.Text(r, "provider"), Json.Text(r, "target"));
            else
                Status("Choose a connection method, then select Add method.");
            var actions = new WrapPanel();
            Action(actions, "Save computer", delegate {
                if (routes.Count == 0) { RemoteError("Add a connection method before saving."); return; }
                var args = new List<string> { "remote", "save", pc == null ? "new" : Json.Text(pc,"id"),
                    pc == null ? "-" : Json.Text(pc,"revision"), name.Text.Trim(), group.Text.Trim() };
                foreach (var item in routes)
                {
                    args.Add(item.Key);
                    args.Add(item.Value == null ? "access" : item.Value.Text.Trim());
                }
                args.Add("--approve");
                RemoteRequest(args.ToArray());
            });
            Action(actions, "Cancel", ShowRemoteDirectory);
            detail.Children.Add(actions);
            if (pc != null)
            {
                var confirm = new StackPanel { Visibility = Visibility.Collapsed };
                Action(actions, "Forget PC…", delegate { confirm.Visibility = Visibility.Visible; });
                confirm.Children.Add(DeskText("Remove “" + Json.Text(pc, "name") + "” and its local shortcuts? The computer and provider accounts are unaffected.", "Text", 14, false));
                var choices = new WrapPanel();
                Action(choices, "Remove from directory", delegate {
                    RemoteRequest(new[] { "remote", "remove", Json.Text(pc, "id"), Json.Text(pc, "revision"), "--approve" });
                });
                Action(choices, "Keep PC", delegate { confirm.Visibility = Visibility.Collapsed; });
                confirm.Children.Add(choices);
                detail.Children.Add(confirm);
            }
        }

        private void AddRemoteError()
        {
            remoteError = DeskText("", "Accent", 14, true);
            remoteError.Visibility = Visibility.Collapsed;
            AutomationProperties.SetName(remoteError, "Remote connection message");
            detail.Children.Add(remoteError);
        }

        private void RemoteError(string message)
        {
            remoteError.Text = message;
            remoteError.Visibility = Visibility.Visible;
            remoteError.BringIntoView();
            Status(message);
        }

        private async void RemoteRequest(string[] args)
        {
            if (remoteBusy || section != "Remote PCs") return;
            remoteBusy = true;
            remoteError.Visibility = Visibility.Collapsed;
            var token = pageRequest.Token;
            detail.IsEnabled = false;
            try
            {
                await core.Read(args, token);
                if (token.IsCancellationRequested) return;
                if (args[1] == "connect") Status("Opened the selected client. Verify the computer and sign in there.");
                else { remoteFilter = ""; RefreshPage(); }
            }
            catch (OperationCanceledException) { }
            catch (Exception e) { if (!token.IsCancellationRequested) RemoteError(e.GetBaseException().Message); }
            finally { remoteBusy = false; detail.IsEnabled = true; }
        }
    }
}

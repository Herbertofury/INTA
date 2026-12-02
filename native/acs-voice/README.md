# Original ACS voice preview

INTA can play a companion greeting using the installed Windows L&H TruVoice engine. The browser passes the verified ACS voice mode, language tuning, and greeting to a helper on the same computer. The helper returns the original WAV and native phoneme and mouth timings using the [Vivify provider contract](https://github.com/kbennett2000/vivify/blob/main/docs/developers/providers.md).

Use a Windows installation with the original 32-bit SAPI4 TruVoice runtime already installed and Node.js available. From the repository root, compile the helper into your existing private staging directory and start it. This example uses the current INTA test stage.

```powershell
$stage = (Resolve-Path 'I:/INTA/build-references/catz5-mac/build/petz-win32/playwright').Path
$source = (Resolve-Path 'native/acs-voice/render-truvoice.cs').Path
$renderer = Join-Path $stage 'inta-truvoice-renderer.exe'
& 'C:/Windows/Microsoft.NET/Framework/v4.0.30319/csc.exe' /nologo /platform:x86 /reference:System.Windows.Forms.dll ('/out:' + $renderer) $source
node native/acs-voice/loopback.mjs --renderer $renderer --staging $stage
```

In INTA, open the companion’s **More** menu, then **Characters & animations**, then **Voice and captions**. Choose **Original TruVoice preview**, paste the pairing token printed by the helper, and press **Preview voice**. The helper listens on `127.0.0.1:5194`. It accepts the INTA Sites and Pages origins and a token generated for the current helper process. To test the site on your computer, append `--development-origin http://127.0.0.1:4197` to the helper command. Change `4197` to your preview server's port when needed.

Pairing stays in the current browser tab. Only **Preview voice** requests original synthesis. On-device voice and captions remain available for ordinary companion messages and if the preview helper is unavailable. The original engine remains in its Windows installation, and the helper removes each generated WAV after serving it. The runtime displays its existing companion animations during the preview. The browser receives original mouth timings. Visual lip-sync still requires the original mouth images as separate drawable layers.

To regenerate a private reference, call the x86 program with the original mode GUID, authored speed, authored pitch, and a path for the WAV. Send the exact greeting on standard input as UTF-8. A speed or pitch of `-1` selects the original engine default. The process prints the native mouth positions and shape bytes as JSON. For the Genie reference, use mode `ca141fd0-ac7f-11d1-97a3-006008273000`, speed `157`, and pitch `64`.

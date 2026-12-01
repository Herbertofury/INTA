# INTA customer-site Microsoft Agent import

The customer site includes a local ACS import studio in **Settings → Bring your own Agent**.

## Try a real character

1. Open the [TMAFE character archive](https://tmafe.com/search) or the [classic character gallery](https://ring.tmafe.com/chars).
2. Download a character you are permitted to use, such as Merlin, Genie, Peedy or Robby.
3. Open the INTA website settings and choose **.ACS file**.
4. Select the downloaded file. It is read in the browser and is not uploaded to INTA.
5. Inspect the character's original animation list and mouth overlays, play animations, and optionally enable embedded frame sounds.
6. The imported character is also installed as the website's roaming companion. Use the companion's own sound setting to enable its embedded frame sounds while it is active.

TMAFE's archive lists the original creator for each file. Character files are not bundled into INTA and must not be redistributed by this project without permission from their respective owners.

## Current support

- Microsoft Agent 2.0 single-file ACS characters.
- Authored animation names, frame timing, layered image composition, weighted frame branches, exit frames, embedded WAV sounds and mouth-overlay records.
- Browser-local import and preview. Imported character data is held in memory for the current visit.
- A bounded 16 MiB input limit, 2,048-pixel dimension limit, and parser locator/length checks.

## Not yet equivalent to the original desktop runtime

- ACF plus ACA multi-file characters are not accepted by this first INTA importer.
- Original Microsoft Agent SAPI4 / TruVoice speech synthesis is not bundled or enabled. Spoken text currently uses a locally installed browser voice; imported mouth overlays react to speech boundaries, not a phoneme-accurate TruVoice timeline.
- The automated suite validates parser loading, malformed inputs, limits and the build output. It does not yet include a redistributable real ACS fixture. Before declaring broad compatibility, test a representative set of licensed files from Microsoft, La Cantoche and user-created TMAFE uploads, including unusual overlays, large sprites, multiple branches and embedded sounds.

The upstream parser adaptation retains its MIT license notice in customer/acs-src/LICENSE-vivify.txt.
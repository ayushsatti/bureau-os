# Bureau on Windows

Download [Bureau 1.1.0 for Windows x64](https://github.com/ayushsatti/bureau-os/releases/download/v1.1.0/Bureau-Portable-1.1.0-win-x64.zip) and [SHA256SUMS.txt](https://github.com/ayushsatti/bureau-os/releases/download/v1.1.0/SHA256SUMS.txt) into the same folder. This portable build is unsigned, so Windows may show an unknown publisher warning.

## Check the download

Run this in PowerShell from the download folder.

```powershell
$file = "Bureau-Portable-1.1.0-win-x64.zip"
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
$expected = ((Get-Content -LiteralPath SHA256SUMS.txt | Where-Object { $_.EndsWith("  $file") }) -split ' ')[0]
if ($actual -ne $expected) { throw "Checksum mismatch" }
"Checksum matches"
```

Choose **Extract All**, then run **Bureau.exe** inside the extracted folder. Keep the supporting files in place. **Help → Add desktop shortcut** creates a shortcut. Press Alt if the menu is hidden.

## First run

The app includes its own runtime. To install a missing Claude Code or Codex CLI using the app, install Node.js with npm first. For an existing CLI, sign in through the provider and choose **Check again** if needed. See the [desktop walkthrough](LOCAL-AGENT.md).

If you skip the connection, the app can open the workspace but needs a working provider to write the brief. Connect under Settings and return to the company form.

## Files and updates

- **Server → Open data folder** opens the profile. Local records live under `%APPDATA%\Bureau\data`. Optional settings go in `data\bureau.env` using names from [.env.example](../.env.example).
- **Server → Change work folder** changes the starting directory for commands. The default is `%USERPROFILE%\Bureau`.
- **Server → Use a hosted Bureau** opens your own server. Hosted accounts and data are separate from the desktop workspace.

Close Bureau before backing up the entire profile, including its secret file. Keep the backup private. To update, extract a new build to a separate folder and launch it after closing the old copy. Removing the extracted files leaves your profile in place.

## Building Windows packages

Run `npm ci` and `npm run dist:win` from the source directory, or double-click `Build-Windows.cmd`. This builds an installer and a self-extracting executable in `release/`. The published ZIP contains the unpacked application. For a development run, use `npm run desktop`.

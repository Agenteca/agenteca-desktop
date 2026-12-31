# Agenteca for Windows and Linux

Browse the Agenteca catalog of extensions for AI assistants (skills, agents, commands, automations, MCP servers), see what each one does, install it and keep it up to date — for Claude Code, Codex, GitHub Copilot, Cursor, OpenCode, Gemini CLI, Antigravity, Qwen Code, Kimi Code, Mistral Vibe and more — in a desktop app.

> Version 0.15.0. Download it from [agenteca.org/download](https://agenteca.org/download), or from the [latest release](https://github.com/Agenteca/agenteca-desktop/releases/latest): `Agenteca-Setup.exe` (Windows), `agenteca_amd64.deb` (Ubuntu, Debian) or `Agenteca-x86_64.AppImage` (other distributions). The Windows installer is not signed yet: Windows SmartScreen warns before the first launch. The app is also in the [Microsoft Store](https://apps.microsoft.com/detail/9N9VZLNL2TT5), signed by Microsoft; a new version reaches it some days later. Once installed, the app tells you when a new version is out.

## Requirements

Nothing else to install to browse the catalog: the app includes the `ahub` command line and runs it on the Node.js built into the app.

**Git** must be installed to install extensions, since they come from their repositories. The `.deb` package depends on it; with the AppImage or on Windows, the app tells you when Git is missing and links to <https://git-scm.com/downloads>.

## What it does

- **Explore**: the official Agenteca catalog, the private space of your company once you signed in (“Settings”, then “Sign in”, or the address of the site of your company), and the registries you added to `ahub`, with a search field, filters by tool and by use. Each extension is a card with its tools, version and popularity.
- **My extensions** and **Updates**: what is installed where you chose, with newer versions one by one or all at once. Before an update, the app says what it changes: a new script, a new online service, another command.
- **The page of an extension**: examples of what to ask, what it adds to your assistant, whether it is safe, in everyday words; then, under Technical information, its source, the exact commands, the result of the security check and every file.
- **Packs**: the ready-made sets of extensions of the catalog for a job (marketing, human resources, legal…), to install whole or in part, with one plan.
- **Selections**: a link of the catalog site can open several extensions at once, to install with one plan. "Share my extensions" makes such a link of yours.
- **Copy to another tool**: the skills you have in one tool, copied to others.
- **Where extensions go**, at the top right: **for you, in every project** (the default: the tools' folders in your home folder), or **in a project folder** you choose. The app remembers the folders you chose.

The app follows the language (English, French, Spanish, Chinese, Hindi) and the light or dark theme of the system.

## Nothing is written without your agreement

Installing, updating or removing first shows the **plan**: every file written, changed or removed, the configuration entries changed, what can run, and the security check. Only that exact plan is applied, after you click **Install now** (or Update, Remove, Copy); if the extension changed in between, nothing is written. An extension that the security check blocks cannot be installed from the app.

## Privacy

The app needs no account (you can sign in, only for the private space of your company) and has no telemetry. It sends your searches to the catalogs, downloads extensions from their repositories, and, for the extensions of the Agenteca catalog, anonymous counts of what is installed, removed or fails to install, that you can turn off. At start, it asks GitHub whether a newer version of the app exists. Details: [PRIVACY.md](PRIVACY.md).

## Code signing policy

The Windows installer is **not signed yet**: Windows SmartScreen warns before the first launch. Each release comes with its SHA-256 checksums, and the version of the [Microsoft Store](https://apps.microsoft.com/detail/9N9VZLNL2TT5) is signed by Microsoft. What is built, from where, and who approves it: [code signing policy](CODE_SIGNING_POLICY.md).

## Install

- **Ubuntu, Debian**: `sudo apt install ./agenteca_amd64.deb` (it also installs Git if needed).
- **Other Linux distributions**: make the AppImage executable (`chmod +x Agenteca-x86_64.AppImage`) and run it. At its first start, it offers to add itself to your applications, so that it is in the menu and opens the links of agenteca.org.
- **Windows**: run `Agenteca-Setup.exe`. It installs for your account only, with no administrator rights.

## Development

```bash
npm install
npm start            # build, then open the app
npm test             # unit tests (they run the real ahub)
npm run lint && npm run typecheck
npm run package:linux    # release/: AppImage and .deb
npm run package:windows  # release/: installer (on Windows)
```

`npm run screenshot` opens the app, waits for the catalog and saves `screenshot.png`. `AGENTECA_USER_DATA` points the settings to another folder, `AGENTECA_OPEN` opens something first (the reference of an extension, a link `agenteca://open?package=…`, `share`, `copy` or `updates`), `AGENTECA_ACTION=install` computes its plan (nothing is written), `AGENTECA_THEME=dark` forces the theme. With no screen, add `--ozone-platform=headless --ozone-override-screen-size=1400,900 --disable-gpu`.

The window is a page with no access to Node.js, served by the app itself under a strict content policy; it exchanges only plain messages with the main process, which checks them. The look and part of the code come from the [VS Code extension](https://github.com/Agenteca/agenteca-vscode).

## License

Apache-2.0. The included `ahub` (`@agenteca/cli`) is Apache-2.0 too; its third-party notices are in `resources/ahub/ahub.cjs.LEGAL.txt`.

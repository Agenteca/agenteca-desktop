# Changelog

## [Unreleased]

## [0.4.2] - 2026-12-22

### Added

- Links `agenteca://open?package=<name>@<catalog>` from the catalog site open the page of that package in the app, whether it is running or not. The link only shows the package: installing still goes through the plan and the user's agreement. The installers register the link (Windows, `.deb`, Microsoft Store package).

### Changed

- The included `ahub` is 0.5.2: agents and commands reach DeepSeek Harness, TRAE and Kimi Code as skills when the tool has no folder for them.

### Fixed

- Launching the app while it is already running no longer leaves a hidden process behind: the second launch shows the window of the first, then ends.

## [0.4.1] - 2026-12-21

### Fixed

- The included `ahub` is 0.5.1: choosing the tools of an installation no longer removes the files of the other tools for the packages already installed; those keep their tools, and the choice is written in `apm.yml`.
- The snap declares no interface (plugs): the Snap Store refuses them in a snap with classic confinement.

## [0.4.0] - 2026-12-20

### Added

- Updates of the app: a few seconds after the start, the app says when a newer version exists, and offers to update now, later, or to skip that version. Nothing is downloaded before you agree. The Windows installer and the AppImage update themselves and install the new version when the app restarts; the .deb package opens the download page. An app installed from a store is updated by the store. `AGENTECA_NO_UPDATE_CHECK=1` turns the check off.
- Signing of the Windows installer through SignPath, once the project is accepted by SignPath Foundation: the release workflow sends the installer to SignPath, waits for an approver, then updates `latest.yml` for the signed file ([code signing policy](CODE_SIGNING_POLICY.md)).
- Packages for the stores: a snap (base core24, classic confinement) for the Snap Store, and an MSIX package for the Microsoft Store. The release workflow uploads the snap when the secret `SNAPCRAFT_STORE_CREDENTIALS` exists, and keeps the MSIX package as an artifact to upload in Partner Center. The workflow can also be run by hand, to build without releasing.

## [0.3.0] - 2026-12-20

### Added

- Junie, the coding agent of JetBrains, among the tools to install into (with `@agenteca/cli` 0.5.0).

## [0.2.1] - 2026-12-20

### Changed

- The descriptions of the catalog show in the language of the editor when the catalog has translated them (with `@agenteca/cli` 0.4.2).
- The seven new uses of the catalog are named in every language: business, cloud, finance, legal, marketing, mobile apps, web browsing and search.
- `curl … | sh` in the documentation of a package is only a warning: official skills that show the installer of their tool can be installed.

## [0.2.0] - 2026-12-19

### Added

- Ten more tools to install into: Antigravity, CodeBuddy, DeepSeek Harness (skills only), Gemini CLI, Kimi Code, Mistral Vibe, Qoder, Qwen Code, TRAE and ZCode (with `@agenteca/cli` 0.4.0).

### Changed

- With fifteen tools, the tool filter shows five main tools and a More tools pill that opens the whole list; a tool you chose stays shown. A package that works with every tool says "All 15 tools" instead of fifteen dots. The list of tools to install for is in two columns.

## [0.1.0] - 2026-12-19

### Added

- First version of the desktop app for Windows and Linux: the catalog (search, filters by tool and by use), the installed packages and their updates, the page of a package (contents, what can run, files, security check) and the plan shown before anything is written.
- The plan of an installation shows the tools it is for, those found on the computer chosen at first; clicking a tool adds or removes it and computes the plan again.
- The Agenteca icon, the "network of agents".
- Packages go for the user, in every project (the default), or in a project folder chosen in the app; the app remembers the folders.
- `ahub` 0.2.5 is included and runs on the Node.js built into the app: the page of a package of the Agenteca catalog opens in well under a second, read from the files the catalog indexed, with no clone. When Git (needed to install) is missing, the app says so and links to its download page.
- English, French, Spanish, Chinese and Hindi; light and dark theme, following the system.
- AppImage, `.deb` (which depends on `git`) and Windows installer built by the CI, not signed.

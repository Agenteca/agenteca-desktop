# Changelog

## [0.20.0] - 2027-01-02

### Changed

- “Explore” starts with what everybody has to do: an email, the meals of the week, a trip, a budget. Word, PDF, Excel and the jobs follow, and a search is sorted as before.
- With `ahub` 0.20.2.

## [0.19.2] - 2027-01-01

### Fixed

- Security check: advice such as “do not tell the user to …” is no longer reported as hiding something from you. With `ahub` 0.20.1.

## [0.19.1] - 2027-01-01

### Fixed

- In a pack, an extension that the pack names as the catalog does now shows what it does. Before, its title was written twice.

## [0.19.0] - 2027-01-01

### Added

- “Add to Claude”, for the extensions that the Claude app can take: the app downloads the file of the skill and opens it with Claude, which shows it and asks before it adds it. Without Claude on the computer, the page of the site has the file and says where to click. With `ahub` 0.20.0.
- “Add to Gemini”: the same page, for Gemini, where only you can add a file.

## [0.18.4] - 2027-01-01

### Fixed

- A server that is overloaded and no longer answers is given up after 15 seconds, and the window says so. Before, “Loading…” could stay for two minutes. With `ahub` 0.19.3.

## [0.18.3] - 2027-01-01

### Fixed

- When the catalog cannot be read, the window now says so in plain words, with a button to try again. “No extension found” no longer appears under it, and the technical reason is in small print.

## [0.18.2] - 2027-01-01

### Fixed

- Security: an extension could name its MCP server so that removing the extension left it in the JSON settings of your assistants. The plan did show that server before the installation, and no extension of the public catalog does it. With `ahub` 0.19.2.
- An extension made to hold up its reader no longer freezes the window.

## [0.18.1] - 2027-01-01

### Added

- When an online service needs what only you have, such as the address of your own server, the plan now names it before you install.

### Fixed

- Some online services (PostHog, for example) gave an address that only Claude Code could read: the other assistants now get the one that the author gives by default, and the service works. To repair one that you already have, update or reinstall it.
- An online service whose address is the one of your own server was announced as a program that starts on your computer.

## [0.18.0] - 2027-01-01

### Added

- The window now says by itself when something you installed has a serious problem: a trap that the security rules of today recognise, or an extension withdrawn from the catalog. It looks when it opens, when what is installed changes, and again every six hours of use; nothing runs when it is closed. As with “Check my extensions”, the catalog does not learn what you have.

## [0.17.0] - 2027-01-01

### Added

- “Check my extensions”, in the list of what is installed: looks again at every extension with the security rules of today, says which ones have a serious problem or were withdrawn from the catalog, with a button to remove them, and which ones lost files, with a button to put them back. Nothing is changed by the check, and the catalog does not learn what you have.

### Fixed

- An extension with a file that you edited by hand could not be updated nor removed: the button “Overwrite these files” did nothing (`ahub` 0.19.0).
- A file that you edited in one extension no longer stops the installation, the update or the removal of another one.

## [0.16.0] - 2027-01-01

### Added

- Windsurf, Kiro, Zed, Cline, Goose, Roo Code, Kilo Code, Warp and the other assistants that read the shared folder `.agents/skills`: one more choice, “Windsurf, Kiro, Zed…” (`ahub` 0.18.0). They get the skills, and the agents and commands turned into skills. What each of them keeps in a place of its own, such as MCP servers, is not set up, and the window that asks before installing says so.

## [0.15.2] - 2027-01-01

### Security

- An extension that sends your passwords or access keys to the internet, or that asks the assistant to hide something from you right next to a dangerous order, is now refused (`ahub` 0.17.0). Until now it only gave a warning. None of the 391 extensions of the catalog is concerned.

### Fixed

- In the folder of a project, GitHub Copilot sees the MCP servers installed for it next to Claude Code (`ahub` 0.16.1). Nothing changes for what is installed for the whole computer.
- What was said about an extension when it was installed is no longer said again each time another one is: it read as if it were about the new one.
- The window says first why an extension is refused, before the lesser remarks, and no longer puts “It is only text: it starts nothing on your computer.” with a tick next to the refusal.

## [0.15.1] - 2026-12-31

### Security

- An automation (hook) of an extension that is written in two parts, a program and its arguments, is no longer installed without its arguments (`ahub` 0.15.1): `bash` alone runs what the assistant sends it, your words included. In the catalog, `mercadopago` and `stripe` were concerned. The next update of a project takes these automations out.

## [0.15.0] - 2026-12-31

### Added

- The window that asks before an installation says what will not be installed: the automations that start a program of the extension by themselves, and the workflows, for the tools other than Claude Code.

## [0.14.1] - 2026-12-30

### Fixed

- A click is no longer lost when the window gets news and draws itself again at that very moment, such as just after an installation.

## [0.14.0] - 2026-12-29

### Changed

- The explanation of `ahub` about what it counts, said once, also shows when the first thing that it would tell is an installation that failed. [PRIVACY.md](PRIVACY.md) says what is sent about failures and removals.
- “Install”, in a list, computes the plan even when the page of the extension cannot be read, as the editors do.

## [0.13.1] - 2026-12-29

### Fixed

- The lists and the open page follow what is done elsewhere: an extension installed or removed with `ahub` in a terminal, by an AI assistant or by switching to another git branch shows in the app within two seconds.

## [0.13.0] - 2026-12-29

### Added

- Sign in with the Google or Microsoft account that your company gives you: choose “Sign in with my work account” under the code, when agenteca.org offers it. The code is then entered on agenteca.org, and “Sign in again” goes back to the same account.

## [0.12.0] - 2026-12-28

### Added

- The site that a company has for itself: in “Settings”, enter its address, then the code on its page. No terminal is needed. A link of this site opens the extension in the app, which first shows the address and sends nothing until you choose “Sign in”.
- “Settings” says when a sign-in has ended, and “Sign in again” goes back to the same site.
- The certificates that your computer trusts are accepted, such as those that a company signs itself. When a server cannot be reached, the message gives the reason.

### Security

- Newer versions of the libraries that build and update the app (`tar`, `minimatch`, `semver`), whose earlier versions have known vulnerabilities.

## [0.11.0] - 2026-12-28

### Added

- The private space of your company: “Settings”, then “Sign in” shows a code to enter on GitHub. The extensions that the space shows you then appear first in the list, and install like the others. A link of the space opens them in the app, and asks you to sign in when needed.
- When a private space limits what you can install from the public catalog, the app shows only what the space has accepted, and says why another extension cannot be installed.

## [0.10.1] - 2026-12-27

### Fixed

- Two extensions with a skill, a command or an agent of the same name install together: the second one gets another name (`setup` becomes `kit-setup`), said before you install. Until now, `ahub` refused them, so that some packs could not be installed with everything they offer.

## [0.10.0] - 2026-12-26

### Added

- The private catalogs of a server you added to `ahub`: once signed in to it (`ahub login --registry <name>`, in a terminal), its extensions appear with those of the public catalog (`ahub` 0.10.1).

### Fixed

- Extensions kept in a private repository install with the sign-ins that git has already saved on the computer. When there is none, the message says what to do.
- Repositories in a GitLab subgroup, in Azure DevOps or on a Bitbucket server of a company were not found.
- The page of an installed extension that came from a private repository opens, and the catalog shows it as installed.

## [0.9.0] - 2026-12-26

### Added

- A pack shows what it can do for you, then the software it can connect to ("Which software do you use?"): what matters most is ticked, the rest is offered.
- “Open everything in the app”, on the page of a pack of agenteca.org, opens that pack with what you ticked there.

### Changed

- What you take from a pack comes without the online services it would connect by itself: only the software you tick is connected (`ahub` 0.9.0).

## [0.8.8] - 2026-12-26

### Fixed

- In a project received from someone else, the programs and online services that are not on this computer yet are listed before installing. Nothing was said about them: they were taken for already installed (`ahub` 0.8.6).

## [0.8.7] - 2026-12-26

### Fixed

- The files that a skill or a command points to outside its own folder are installed with it: the assistant was sent to files that were not there. Fifteen extensions of the catalog had this problem (`ahub` 0.8.5).

## [0.8.6] - 2026-12-26

### Added

- The license of a skill is installed next to it.

### Changed

- Works with `apm` 1.0, the tool of Microsoft that shares the same files: a project where `apm install` had run could no longer be opened (`ahub` 0.8.4).

### Fixed

- An MCP server whose author left the address empty is no longer written in the configuration of the tools, where it could not work. The plan names it.
- A search typed before the list of the catalog has arrived no longer leaves the installed extensions under their technical names ("operations" for "Check client identity files (KYC)").

## [0.8.5] - 2026-12-25

### Changed

- The first installation from a large repository downloads what the package needs only: seconds instead of a minute for the largest ones.

### Fixed

- Removing a package takes away the `opencode.json` created for it.

## [0.8.4] - 2026-12-25

### Fixed

- Windows: the links of the catalog site open the app as soon as it is installed, without a first launch, and they are removed with it.
- **At the next launch**, in the question of an update, installs it when the app is closed: until now it did nothing, and the same question came back each time (Windows and AppImage).
- Windows: **Restart now**, in the same question, installs the update and opens the app again by itself: until now the setup window asked its questions again.

## [0.8.3] - 2026-12-24

### Fixed

- Before an installation, the tools shown as chosen are those that will receive the extension. In a project with several tools, a tool you had just unticked stayed ticked, and ticking another one brought the first one back.

### Changed

- The included `ahub` is 0.8.2.

## [0.8.2] - 2026-12-24

### Fixed

- **Remove** and **Update** work on the page of an extension opened from the catalog: they always ended with "is not a direct dependency".
- Installed extensions are recognised by their source, not by their name: a dozen extensions of the catalog were never marked as installed, or were in place of another one.

### Changed

- The included `ahub` is 0.8.1.

## [0.8.1] - 2026-12-24

### Fixed

- The Packs tab did nothing when it was clicked (0.7.0 and 0.8.0): the app ignored that message of its own window. Every message is now listed in one place, and one that is missing no longer compiles.

## [0.8.0] - 2026-12-24

### Added

- **The AppImage in your applications**: at its first start, the app offers to add itself to the menu of the computer. « Open in the app » on agenteca.org then opens it, which only the `.deb` package could do. The entry follows the file when you move it, and disappears from the menu once you delete it. The question comes once per version.

### Fixed

- The AppImage opens on systems without FUSE 2, such as Ubuntu 22.04 and later, where it stopped with « AppImages require FUSE to run ». It is also 6 % smaller.

## [0.7.0] - 2026-12-24

### Added

- **Packs**: a new tab lists the ready-made sets of extensions of the catalog (marketing, human resources, legal…). Opening one shows its extensions, ticked; you untick what you do not want, then install them all with one plan.

### Changed

- Everything about security is said in plain words: what the check found, what an extension can start, what happens before you agree. The exact commands and addresses stay one click away in the plan.
- `ahub` 0.8.0.

## [0.6.0] - 2026-12-23

### Changed

- Extensions are shown by what they do (« Create and edit Word documents »), in your language, as on the catalog site; their technical name (`docx`) stays in small print. The plan and the messages use these names too.
- `ahub` 0.7.0.

## [0.5.0] - 2026-12-22

### Added

- Several extensions at once: a link of the catalog site with several extensions (a selection somebody shared) opens them in the app, ticked; you untick what you do not want, then approve one plan. **Share my extensions**, in My extensions, makes such a link of what is installed; it names what it leaves out (what is not in the catalog).
- **What an update changes**, in plain words, extension by extension, before you approve it: a new script, a new automation, a new online service or another command come first, with the exact command or address, then what your assistant reads. A link shows the exact difference on GitHub or GitLab, and the app says so when nothing changes in the extension itself.
- **Copy to another tool**: the skills one tool has, written by you or installed, copied to other tools after the same plan. The originals stay where they are, and the app says which tools already have them.
- The page of an extension shows examples of requests to try, what it adds to your assistant, and whether it is safe, in everyday words. The source, the exact commands, the check line by line and every file are under Technical information.

### Changed

- "Package" is now "extension" everywhere, like on the catalog site, and "hook" is "automation".
- The plan starts with a few plain sentences; the list of every file is one click below. What an installed extension already runs is no longer listed again as if it were new.
- Extensions already installed show the description of the catalog, in your language.
- `ahub` 0.6.0.

### Fixed

- An extension with scripts is no longer said to start no program: the app says that nothing runs during the installation, and that its scripts run only if your assistant starts them.
- An installation for more than five tools at once was ignored.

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

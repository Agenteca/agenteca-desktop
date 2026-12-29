# Privacy policy — Agenteca desktop app

Effective date: 29 December 2026.

This policy covers the Agenteca desktop app for Windows and Linux (this repository) and the `ahub` command line it includes (`@agenteca/cli`, `@agenteca/core`). Questions: <agenteca@proton.me>.

## In short

The app needs no account, has no telemetry, and sends no crash reports. You can sign in, only to use the private space of your company. At start, it asks GitHub whether a newer version exists. To show the catalog, it asks the catalogs for packages. When you install or update a package listed in an Agenteca catalog, `ahub` tells that catalog the package name, its version and the target tool, so that installs can be counted. If the installation fails, it also tells the reason, taken from a short list, and when you remove a package, it tells that catalog the package name and the target tool. These numbers are used to show the number of installs and to repair what does not work: no identifier, no IP address kept, no error message, nothing about your project. You can turn this off.

## What stays on your computer

- **Settings of the app**: where packages go (for you, or a project folder) and the project folders you chose, in `settings.json` of the app's folder (`~/.config/Agenteca` on Linux, `%APPDATA%\Agenteca` on Windows).
- **Menu entry (AppImage only)**: if you agree to add the app to your applications, `agenteca.desktop` and its icon in `~/.local/share`, so that your system lists the app and opens the links of agenteca.org with it.
- **Files of the packages**: when you agree to an installation, update or removal, `ahub` writes or removes the package's files in your home folder (for you, in every project) or in the project folder, plus `apm.yml` and `apm.lock.yaml`, and keeps a cache of the git repositories it read. It writes its own settings to `~/.config/ahub/config.json`.

## Network requests

| Destination                                                                          | When                                                                                                                                 | What it receives                                                                                                                                                                         |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Agenteca catalog (`agenteca.org`) and the catalogs you added to `ahub`           | When the app shows the catalog, or you search or open a package                                                                      | Your search words, the names of the packages you open, your IP address                                                                                                                   |
| The Agenteca catalog (`agenteca.org`), once you signed in and are in a private space | When the app shows the catalog, or you open, install or update a package                                                             | Your sign-in, the extensions of the space you read or install. It records who read or installed which extension of the space                                                             |
| The Agenteca catalog that lists a package you install, update or remove              | After an installation, an update, a removal or a failure, unless install counts are off                                              | The package name, its version, the target tool, the reason of a failure (from a short list), your IP address (used for one day in memory to count one computer once, never written down) |
| The git hosts of the packages (for example GitHub)                                   | When you open, install or update a package                                                                                           | The repository requested, your IP address, and the credentials of your own git configuration for private repositories                                                                    |
| GitHub (`api.github.com`, `github.com`)                                              | A few seconds after the app starts, unless it comes from the Microsoft Store or the Snap Store, or `AGENTECA_NO_UPDATE_CHECK` is set | The request for the latest version of the app, your IP address. The new version is downloaded from GitHub only after you choose to update                                                |
| The page you open with a link of the app (a package page, the Git download page)     | When you click it                                                                                                                    | What your browser sends to any website                                                                                                                                                   |

The git hosts and the catalogs you add handle that information under their own privacy policies. The Agenteca catalog handles it as described on <https://agenteca.org/privacy>.

## Install counts

Counted: installations and updates, installations that fail, and removals. For a failure, `ahub` sends a reason taken from a short list (for example: the repository did not answer, or files were already in the way), never the error message, which could hold the name of a folder. An installation that you refuse is not counted.

The first time `ahub` would send a count, the app shows what it sends and sends nothing: counting starts the next time. You can turn counts off at once from that message, or later with `ahub config set install-count off`. Counts are off when `DO_NOT_TRACK` is set. The Agenteca catalog only keeps a total per package, day and tool, and per reason for the failures.

## Credentials

The app asks for no password or key. Access to private repositories relies on your existing git configuration; neither the app nor `ahub` reads or stores those credentials itself.

**Signing in is optional.** “Settings”, then “Sign in” shows a code that you enter on GitHub (`ahub login` does the same in a terminal). GitHub then tells the Agenteca catalog which account you have, with no access to your repositories. With “Sign in with my work account”, you enter the code on agenteca.org, where you sign in with the Google or Microsoft account that your company gives you, and GitHub is not told. If your company has its own Agenteca site, you enter its address and the code on that site instead: neither GitHub nor agenteca.org is told. `ahub` keeps that sign-in in its settings folder on your computer, in a file that only you can read. It sends it to that server only, to read your private spaces and private catalogs, and never to read the public catalog of agenteca.org. “Sign out” (or `ahub logout`) removes it, with the copies of what came from your private spaces.

## Retention

The Agenteca catalog keeps install counts as totals per package, day and tool, with nothing that identifies you (failures and removals: two years at most), and a server log of limited size (see <https://agenteca.org/privacy>). The local files above remain until you delete them or uninstall the app.

## Changes

Changes to this policy are published in this repository, with their date.

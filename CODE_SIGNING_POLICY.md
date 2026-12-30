# Code signing policy

**The Windows installer is not signed yet.** The project has no certificate: Windows SmartScreen warns before the first launch. Until then, two ways to check what you install:

- the app of the [Microsoft Store](https://apps.microsoft.com/detail/9N9VZLNL2TT5), which Microsoft signs;
- the SHA-256 checksums of each [release](https://github.com/Agenteca/agenteca-desktop/releases), in `SHA256SUMS.txt`.

This page says how the installer is built today, and what will be signed once there is a certificate.

## What will be signed

The Windows installer of the Agenteca app, `Agenteca-Setup.exe`, attached to the [releases](https://github.com/Agenteca/agenteca-desktop/releases) of this repository.

- **Built from this repository only.** The installer is built by the [release workflow](.github/workflows/release.yml) on GitHub-hosted runners, from a tag `vX.Y.Z` of this repository. It contains the app (this repository), `ahub` (built from [agenteca-cli](https://github.com/Agenteca/agenteca-cli) and [agenteca-core](https://github.com/Agenteca/agenteca-core), maintained by the same team), and the open source runtime [Electron](https://github.com/electron/electron) with its own licenses.
- **Signed only after a person approves it.** An approver will check that each signing request comes from that workflow and that tag.
- **Nothing else.** The packages for Linux are not signed this way. The Microsoft Store signs its own package.

## Team roles

The project is maintained by one person, under the GitHub account [Agenteca](https://github.com/Agenteca).

| Role                     | Who                                                                                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Committers and reviewers | Members of the [Agenteca](https://github.com/Agenteca) account. Every change that does not come from a member is reviewed by a member before it is merged. |
| Approvers                | The owner of the [Agenteca](https://github.com/Agenteca) account.                                                                                          |

All members use multi-factor authentication on GitHub.

## Privacy

The app sends information to other networked systems only as described in its [privacy policy](PRIVACY.md): searches to the catalogs, the repositories of the packages you install, anonymous counts of what is installed, removed or fails to install, that you can turn off, and a check for a newer version of the app. It has no account and no telemetry.

## Reporting

To report a problem with a file of a release: agenteca@proton.me, or the [security policy](SECURITY.md) for a vulnerability.

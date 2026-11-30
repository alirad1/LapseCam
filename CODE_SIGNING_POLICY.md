# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org).

This covers the Windows release files of LapseCam (the installer and the portable exe)
published on the [GitHub releases page](https://github.com/alirad1/LapseCam/releases).

## How releases are signed

Every signed file is built from the source in this repository by the
[Windows release workflow](.github/workflows/windows-release.yml) on GitHub-hosted
runners. The workflow submits the unsigned build to SignPath, and each signing request is
approved by hand before anything is signed. Nothing is signed on a developer machine.

Only LapseCam's own files are signed. Third-party components bundled with the app
(Electron, FFmpeg) come from their upstream projects unmodified.

## Team roles

LapseCam is maintained by one person, who holds every role:

- Committers and reviewers: [Ali Rad (@alirad1)](https://github.com/alirad1)
- Approvers: [Ali Rad (@alirad1)](https://github.com/alirad1)

Changes from outside contributors (pull requests) are reviewed by a committer before they
are merged. All team members use multi-factor authentication on GitHub and SignPath.

## Privacy policy

LapseCam records and encodes everything locally. Recordings, frames and settings never
leave your computer, and there is no account, analytics or telemetry.

The only network request the app makes on its own is an update check: on launch it asks
the GitHub API (`api.github.com`) for the latest LapseCam release. No personal data is
sent. You can turn this off in Settings (uncheck "Check for updates on launch"). Apart from that,
this program will not transfer any information to other networked systems unless
specifically requested by the user or the person installing or operating it (for example,
clicking "Visit Website" or "View on GitHub").

GitHub's handling of that request is covered by the
[GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

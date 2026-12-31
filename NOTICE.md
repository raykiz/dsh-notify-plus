# Attribution

dsh-notify-plus is an independent community plugin for DeepSeek Harness.

The desktop adapters and both PowerShell scripts derive from
[dsh-notification 0.2.0](https://github.com/nishit130/dsh-notification)
by Nishit Patel. Its host lifecycle, client session observation, click-to-focus
behavior and configuration informed the merged implementation. The original
MIT copyright and permission notice are included in [LICENSE](LICENSE).

The local dsh-approval-buttons project supplied the Swift helper, request
queue and session navigation. This distribution combines the two projects
under one plugin registration, adds shared notification routing and tests,
and omits the DeepSeek application icon. The npm package includes the universal
DSH Approvals app as a ZIP, built from helper/Sources/main.swift and
helper/Info.plist using scripts/package-macos.sh. The same archive was
published with v0.1.0 and remains available separately on GitHub Releases.
The app is ad hoc signed and has not been notarized by Apple.

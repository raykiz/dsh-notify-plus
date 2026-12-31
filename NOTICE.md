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
and omits the DeepSeek application icon. Prebuilt copies of the Swift helper are available separately on GitHub Releases. The npm package contains only source and documentation.

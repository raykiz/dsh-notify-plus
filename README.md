# dsh-notify-plus

[简体中文](README.zh-CN.md) · [MIT](LICENSE) · [Attribution](NOTICE.md)

One community plugin for DeepSeek Harness Desktop and Web. Get a session reminder when a turn finishes or needs input. On macOS, expand a permission notification and choose **允许一次** (Allow once) or **拒绝** (Reject). Click the body to review the request in DSH.

| Channel | Defaults | Where it runs |
| --- | --- | --- |
| Browser / Electron | On, hidden or unfocused windows, 5 s minimum for completion | Viewing machine |
| Interactive approvals | On, bundled helper, 20 s timeout | macOS host |
| Host notifications | Off to prevent duplicate local reminders | macOS, Windows or Linux host |
| Outgoing webhook | Off | Host |

## Install in Desktop

1. In the DSH Desktop plugin manager, choose **Add plugin → Install third-party plugin** and enter [`dsh-notify-plus`](https://www.npmjs.com/package/dsh-notify-plus).
2. Restart DSH. On macOS 13 or later, allow notifications for **DSH Approvals** when prompted. No separate download or build is necessary.
3. On a permission request, expand the notification to choose Allow once or Reject. Click its body to review the session instead.

Alternatively, extract a [source release](https://github.com/raykiz/dsh-notify-plus/releases/latest) and enter the absolute directory path containing this project's package.json. Keep that directory in place because local installs link to it.

The local directory flow was verified with the Desktop 0.4.0-rc.2 plugin manager. Some older DSH CLI releases reserve the desktop profile for Electron. For Web, run `dsh plugin --profile web add "$PWD"` from the checkout instead. The commands shown here use a POSIX shell.

**Migrating from dsh-notification or dsh-approval-buttons?** Back up the profile first. Remove those entries from the bundle list and migrate overrides to `notify-plus` before restarting. Keep only one approval handler enabled. An existing compatible DSH Approvals 0.2.0 helper can be reused.

## Built-in macOS approvals

Version 0.2.0 includes a universal (Apple silicon and Intel) DSH Approvals 0.2.0 app. It requires no Swift compiler, Xcode, administrator access or npm installation hook.

On first Desktop activation with approvals enabled, the host checks the bundled ZIP's SHA-256, extracts it locally, validates its code signature, bundle identifier and version, then installs it in `~/Applications/DSH Approvals.app`. The new helper starts in the background to request permission. Existing compatible apps are reused. No additional network request is made. Web hosts on macOS prepare the helper on the first approval. Other platforms skip setup.

If nothing appears, check **System Settings → Notifications → DSH Approvals**. A conflicting or invalid app is left untouched. Check `host.log` for `helper-installed`, `helper-reused` or a setup failure. To disable setup, set `nativeApprovals: false` before loading the plugin. To remove the helper, disable it, restart DSH and move the app to Trash once it is idle.

**Signing and fallback.** The bundled app is ad hoc signed and has no Apple notarization. macOS may block launch. Approval falls back to DSH. See [Apple's guidance](https://support.apple.com/en-us/102445). The [standalone ZIP and unsigned PKG](https://github.com/raykiz/dsh-notify-plus/releases/tag/v0.2.0) are optional. If you prefer, review and build the Swift source.

<details>
<summary>Optional source build and smoke test</summary>

With Node.js 24 and Apple's command-line developer tools installed, run the following from the source checkout. This builds and locally signs a menu-less helper. No installation script runs during npm installation.

```sh
npm ci
npm run build:mac
open "$HOME/Applications/DSH Approvals.app"
```

After granting notification permission, run `npm run test:mac` to send an isolated test notification. Choose **拒绝**. The test executes no agent action.

</details>

- Approval waits for a button for up to 20 seconds. Missing helper, failed delivery, dismissal and timeout delegate to DSH. Cancelled requests remain cancelled.
- Clicking the body raises Desktop and requests navigation to the session. This never grants permission. Navigation requires the local desktop client and an available session.
- The banner shows only the tool and a shortened reason. Review the full request in the app if unsure. Focus modes may hide a delivered banner.
- The helper reads a private file queue under `~/.dsh/tools/dsh-approval-queue`. Processes running as the same user can access it. Use `nativeApprovals: false` when untrusted processes can write there. Keep native approvals disabled on shared hosts.

## Configure

Add an override to `~/.dsh/profiles/desktop/cordis.patch.yml` or the equivalent Web profile. Only include fields you want to change.

```yaml
- id: notify-plus
  name: dsh-notify-plus
  config:
    title: DeepSeek Harness
    browser: true
    browserOnlyWhenHidden: true
    desktop: false
    notifyOnIdle: true
    notifyOnError: true
    notifyOnApproval: true
    minTurnDurationMs: 5000
    nativeApprovals: true
    timeoutMs: 20000
```

`notifyOnApproval: false` disables both pending-input reminders and interactive approvals. `nativeApprovals: false` keeps ordinary reminders. If a native request falls back to the UI, the browser may then show a waiting reminder. Set `desktopAppId` to override the Windows toast identity. Linux desktop delivery uses notify-send and click-to-focus uses wmctrl. The macOS host channel uses osascript.

Set `DSH_NOTIFY_PLUS_WEBHOOK_URL` in the host environment to enable outgoing JSON POST messages. The legacy `webhookUrl` option is also supported. Prefer an environment variable to avoid storing secrets in profile settings. Payloads can include tool names, reasons and error text. Webhook responses cannot approve requests. Leave the webhook unset to keep these messages local.

## Development and support

Run these in a source checkout using Node.js 24.

```sh
npm ci
npm run check
npm test
npm run check:mac
```

The last step compiles and verifies a temporary macOS build without replacing your helper. For troubleshooting, match request IDs across `host.log` and `helper.log` in the queue directory. Check `status.json` for authorization. Do not post private request files in issues.

Tested against DSH Desktop 0.4.0-rc.2 on macOS. Windows and Linux notification adapters have simulated tests only. See [NOTICE.md](NOTICE.md) for upstream credits.

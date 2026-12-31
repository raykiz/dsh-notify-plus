# dsh-notify-plus

[简体中文](README.zh-CN.md) · [MIT](LICENSE) · [Attribution](NOTICE.md)

One community plugin for DeepSeek Harness Desktop and Web. Get a session reminder when a turn finishes or needs input. On macOS, expand a permission notification and choose **允许一次** (Allow once) or **拒绝** (Reject). Click the body to review the request in DSH.

| Channel | Defaults | Where it runs |
| --- | --- | --- |
| Browser / Electron | On, hidden or unfocused windows, 5 s minimum for completion | Viewing machine |
| Interactive approvals | On when the optional helper is available | macOS host |
| Host notifications | Off to prevent duplicate local reminders | macOS, Windows or Linux host |
| Outgoing webhook | Off | Host |

## Install in Desktop

1. In the DSH Desktop plugin manager, choose **Add plugin → Install third-party plugin** and enter [`dsh-notify-plus`](https://www.npmjs.com/package/dsh-notify-plus).
2. Restart DSH. For ordinary notifications, you're done.
3. For permission buttons on macOS, download the [DSH Approvals installer](https://github.com/raykiz/dsh-notify-plus/releases/download/v0.1.0/DSH-Approvals-0.2.0-macOS-universal.pkg) and follow the setup below.

Alternatively, extract a [source release](https://github.com/raykiz/dsh-notify-plus/releases/latest) and enter the absolute directory path containing this project's package.json. Keep that directory in place because local installs link to it.

The local directory flow was verified with the Desktop 0.4.0-rc.2 plugin manager. Some older DSH CLI releases reserve the desktop profile for Electron. For Web, run `dsh plugin --profile web add "$PWD"` from the checkout instead. The commands shown here use a POSIX shell.

**Migrating from dsh-notification or dsh-approval-buttons?** Back up the profile first. Remove those entries from the bundle list and migrate overrides to `notify-plus` before restarting. Keep only one approval handler enabled. An existing compatible DSH Approvals 0.2.0 helper can be reused.

## Optional macOS buttons

**macOS 13 or later, Apple silicon and Intel.** Plugin v0.1.0 works with DSH Approvals v0.2.0. The prebuilt helper needs no Xcode or Swift compiler.

1. [Download the PKG](https://github.com/raykiz/dsh-notify-plus/releases/download/v0.1.0/DSH-Approvals-0.2.0-macOS-universal.pkg) and double-click to install for your account. Alternatively, extract the [ZIP](https://github.com/raykiz/dsh-notify-plus/releases/download/v0.1.0/DSH-Approvals-0.2.0-macOS-universal.zip) and move `DSH Approvals.app` to `~/Applications/` in your home directory.
2. In Finder press ⇧⌘G, enter `~/Applications/` and open **DSH Approvals**. It runs in the background without a window.
3. Allow alerts for **DSH Approvals** in System Settings → Notifications. Expand the next approval notification to see its actions.

**Signing.** The app is ad hoc signed. The PKG is unsigned. Neither is notarized by Apple, so macOS may block installation or launch. Check the [SHA-256 sums](https://github.com/raykiz/dsh-notify-plus/releases/download/v0.1.0/DSH-Approvals-0.2.0-macOS-universal-SHA256SUMS.txt) and [Apple's guidance](https://support.apple.com/en-us/102445). If unsure, keep using in-app approvals or inspect and build the source. The plugin never downloads or runs an installer in the background.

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

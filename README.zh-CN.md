# dsh-notify-plus

[English](README.md) · [MIT 许可证](LICENSE) · [上游项目与署名](NOTICE.md)

为 DeepSeek Harness Desktop 和 Web 提供任务完成、错误、等待输入和权限提醒。macOS 用户可在系统通知的“选项”里点**允许一次**或**拒绝**，也可以点正文回到对应会话查看详情。

| 渠道 | 默认设置 | 适用环境 |
| --- | --- | --- |
| 浏览器或 Electron | 开启，窗口失焦或隐藏时提醒，完成提醒默认过滤 5 秒以内的任务 | 查看会话的机器 |
| 原生审批按钮 | 内置助手，默认等待 20 秒 | macOS 主机 |
| 主机普通通知 | 关闭，避免和浏览器重复 | macOS、Windows、Linux |
| Webhook | 关闭 | DSH 主机 |

## 安装到 Desktop

1. 在 DSH Desktop 的插件管理器选择“添加插件 → 安装第三方插件”，输入 npm 包名 [`dsh-notify-plus`](https://www.npmjs.com/package/dsh-notify-plus)。
2. 重启 DSH。macOS 13 及以上版本首次启用时，按系统提示允许 **DSH Approvals** 发送通知。无需单独下载或编译助手。
3. 收到权限请求后，在通知的“选项”里选择“允许一次”或“拒绝”。点击正文可回到 DSH 查看详情。

也可解压[源码包](https://github.com/raykiz/dsh-notify-plus/releases/latest)，安装时填写包含 package.json 的目录绝对路径。请保留该目录，本地安装会链接到它。

已用 Desktop 0.4.0-rc.2 的插件管理器验证本地目录安装。部分旧版 DSH CLI 只允许 Electron 管理桌面配置。Web 用户可在源码目录运行 `dsh plugin --profile web add "$PWD"`。文档中的命令使用 POSIX Shell。

**从旧版迁移**时请先备份配置目录，停用 dsh-notification 和 dsh-approval-buttons，把原来 notify 和 approval-buttons 两项的配置合并到 notify-plus。已有兼容的 DSH Approvals 0.2.0 助手可直接复用。

## 内置 macOS 审批助手

从 v0.2.0 开始，插件内置了 DSH Approvals 0.2.0 通用版，支持 Apple 芯片和 Intel。无需管理员权限、Xcode 或 Swift 编译器。安装时即使禁用了 npm 脚本也能使用。

桌面端首次加载插件时，如果已启用审批通知，插件会检查内置 ZIP 的 SHA-256，在本地解压并验证应用签名、标识和版本，将助手放到 `~/Applications/DSH Approvals.app`。新安装的助手会在后台启动并请求通知权限。已有兼容助手时直接复用，全程无需额外联网。macOS 上的 Web 主机在首次审批时准备助手。其他平台跳过这一步。

如未出现横幅，请检查“系统设置 → 通知 → DSH Approvals”。已有文件冲突或校验失败时，插件会保留原文件并交回应用内审批。可在 host.log 查看 helper-installed、helper-reused 或失败记录。要关闭自动安装，请在加载前设置 `nativeApprovals: false`。如需移除助手，关闭此选项并重启 DSH，等助手退出后将其移到废纸篓。

**签名与备用安装**　内置应用为临时签名，尚未通过 Apple 公证。macOS 可能阻止启动，届时仍可在 DSH 内审批。请参考 [Apple 安全提示](https://support.apple.com/zh-cn/102445)。[独立 ZIP 和未签名 PKG](https://github.com/raykiz/dsh-notify-plus/releases/tag/v0.2.0) 可用于手动安装，也可自行检查源码并编译。

<details>
<summary>可选：从源码编译和测试</summary>

安装 Node.js 24 和 Apple 命令行开发工具后，在源码目录编译并启动助手。

```sh
npm ci
npm run build:mac
open "$HOME/Applications/DSH Approvals.app"
```

授权后运行 `npm run test:mac` 可发一条独立测试通知，点“拒绝”即可验证。测试不会执行工具调用。

</details>

- “允许一次”仅对当前请求生效。点正文只唤起 DSH 并尝试打开会话，需要本地桌面客户端已连接、会话仍可用。
- 超时、关闭通知、助手缺失、发送失败都会交回应用内审批。请求已取消时不会继续等待或自动通过。专注模式可能让已送达的通知只显示在通知中心。
- 横幅仅显示工具名和截断的原因，无法确认操作内容时请进入应用查看完整请求。
- 队列位于 `~/.dsh/tools/dsh-approval-queue`。同一系统账户下的进程可能读写回执。共享主机或有不可信程序能写入该目录时，请关闭原生审批。

## 配置

在 `~/.dsh/profiles/desktop/cordis.patch.yml` 或 Web 对应配置文件里添加需要修改的选项。以下为常用默认值。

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

关闭 nativeApprovals 可保留普通提醒。关闭 notifyOnApproval 会一起关闭等待输入提醒和审批按钮。原生审批交回应用后，浏览器仍可能发出等待处理的提醒。Windows 可用 desktopAppId 指定通知身份。Linux 使用 notify-send 和 wmctrl。macOS 主机普通通知使用 osascript。

Webhook 默认关闭。配置主机环境变量 `DSH_NOTIFY_PLUS_WEBHOOK_URL` 后，插件会向指定地址发送 JSON，可能包含工具名、审批原因或错误信息。兼容旧版 webhookUrl 配置，建议通过环境变量传入，避免把密钥写进可共享的配置文件。Webhook 返回值不参与审批。

## 开发与排查

运行 `npm run check`、`npm test` 检查语法和自动化测试。macOS 可运行 `npm run check:mac` 临时编译验签，不会替换已安装的助手。按请求 ID 对照队列目录中的 host.log 和 helper.log，授权状态见 status.json。提交问题时请去掉敏感信息。

在 macOS 和 DSH Desktop 0.4.0-rc.2 上验证。Windows 和 Linux 通知适配器仅经过模拟测试。项目基于 Nishit Patel 的 dsh-notification 0.2.0 和本地 dsh-approval-buttons 合并开发，详见 [NOTICE.md](NOTICE.md)。

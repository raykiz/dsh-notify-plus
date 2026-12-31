# 发布检查

本项目由 dsh-notify-plus contributors 维护。保留 LICENSE 和 NOTICE.md，其中包含原项目的 MIT 版权声明和来源。

1. 在独立源码目录使用 Node.js 24 执行下列命令，确保工作区没有个人配置、日志或本地安装包。

```sh
npm ci
npm run check
npm test
npm run check:mac
npm run test:mac
npm pack
npm publish --dry-run --access public --registry=https://registry.npmjs.org/
```

后两项 macOS 测试需在 Mac 上运行。交互测试会按需安装助手，在测试通知点“拒绝”。核对 npm 包中的助手 ZIP 与 Release 附件逐字节一致，包内不含 PKG、用户配置或上游产品图标。

2. 核对 package.json 中的版本号、仓库地址和署名，确认 Git 工作区干净。推送 main 分支，并为同一提交创建对应版本标签。
3. 在 [GitHub Releases](https://github.com/raykiz/dsh-notify-plus/releases) 发布标签对应的源码，并附上已核对的 npm 安装包。
4. 通过 `npm whoami --registry=https://registry.npmjs.org/` 核对账号。首次发布前或登录过期时使用 `npm login --registry=https://registry.npmjs.org/`。对已核对的文件执行 `npm publish ./dsh-notify-plus-0.2.0.tgz --access public --registry=https://registry.npmjs.org/`。版本变化时同步修改文件名。
5. 用 `npm view dsh-notify-plus version dist.integrity --registry=https://registry.npmjs.org/` 核对版本与本地安装包完整性。

## 发布 macOS 助手

在配有 Xcode 的 Mac 上确认 Swift 源码与目标标签一致，运行以下命令。脚本从 Info.plist 读取助手版本，构建 macOS 13 以上的 arm64 和 x86_64 通用应用，生成当前用户安装包、ZIP 及独立校验文件。不会替换本机助手。

```sh
sh scripts/package-macos.sh
cd .build/macos
shasum -a 256 -c DSH-Approvals-*-SHA256SUMS.txt
installer -dominfo -pkg DSH-Approvals-0.2.0-macOS-universal.pkg
```

确认安装目标仅为 CurrentUserHomeDirectory。按实际版本向同一 GitHub Release 添加三个文件，并在发布说明中更新下载地址、支持的系统版本和签名状态。现有脚本给应用加临时签名，PKG 未签名，均未公证。不要覆盖既有下载文件。若更改助手内容，请先提高助手版本。上传后重新下载并校验两个文件。

若助手未变，直接复用 helper/ 中的原始 ZIP 及对应发布附件。若更新助手，先构建新版本并核验，再同步修改 helper/ 中的压缩包、mac-helper.js 中的版本和 SHA-256、package.json 文件清单、文档及测试。用安装前后两个干净目录核对首次初始化和已有助手复用。

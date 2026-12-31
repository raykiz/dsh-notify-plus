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

后两项 macOS 测试需在 Mac 上运行。交互测试需要已安装助手，在测试通知点“拒绝”。核对 npm 文件列表，只分发脚本、助手源码、许可和说明，不分发已签名的应用或上游产品图标。

2. 在 GitHub 创建空仓库，按 GitHub 提供的地址设置 origin。若准备发布到 npm，在 package.json 添加实际的 repository 和 bugs 地址。检查包名是否仍可用。改名时同步更新 client.js 中的模块 ID、index.js 的 name 和 cordis.patch.yml 的 name。
3. 确认版本号、署名和改动，提交后推送 main 分支。用与 package.json 版本一致的标签发布源码。可以只发布 GitHub 仓库，让用户通过本地目录安装。
4. 如需发布 npm，用 `npm login --registry=https://registry.npmjs.org/` 登录有发布权限的账号，重新运行测试与打包，核对最终 tarball，然后对已核对的文件执行 `npm publish ./dsh-notify-plus-0.1.0.tgz --access public --registry=https://registry.npmjs.org/`。版本变化时相应修改文件名。

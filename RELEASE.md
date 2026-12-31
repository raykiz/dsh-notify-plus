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

2. 核对 package.json 中的版本号、仓库地址和署名，确认 Git 工作区干净。推送 main 分支，并为同一提交创建对应版本标签。
3. 在 [GitHub Releases](https://github.com/raykiz/dsh-notify-plus/releases) 发布标签对应的源码，并附上已核对的 npm 安装包。
4. 通过 `npm whoami --registry=https://registry.npmjs.org/` 核对账号。首次发布前或登录过期时使用 `npm login --registry=https://registry.npmjs.org/`。对已核对的文件执行 `npm publish ./dsh-notify-plus-0.1.0.tgz --access public --registry=https://registry.npmjs.org/`。版本变化时同步修改文件名。
5. 用 `npm view dsh-notify-plus version dist.integrity --registry=https://registry.npmjs.org/` 核对版本与本地安装包完整性。

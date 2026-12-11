# 工单风险桌宠安装向导

这是既有桌宠 0.9.6 的蓝色玻璃与暖金插画安装入口。视觉/UI 可交付；本次未执行真实 Windows 安装集成测试。

## 预览

从项目父目录（`risk-pet-dec10`）运行：

```powershell
npm exec electron -- installer --preview
```

也可直接在浏览器打开 `installer/index.html`，安全查看静态界面；此方式不安装软件，不读取真实磁盘空间，也不能打开系统目录选择器。Electron `--preview` 可查询磁盘并选择目录，但会阻止安装写入。底部四态切换、示例进度及预览标识仅供审阅，生产模式不提供这些控件。

## 构建

先确认父项目依赖已安装，并已生成 `release-build/RiskPet-0.9.6-win.exe` 与对应的 `release-build/win-unpacked/`。在 `installer` 目录执行：

```powershell
node ../node_modules/electron-builder/cli.js --win portable --x64
```

输出为父目录 `animated-release/RiskPet-0.9.6-AnimatedSetup.exe`。外层是当前用户运行的 portable 向导，打包时将标准 NSIS 安装包内嵌为 `RiskPet-install.exe`。

**每次重建底层 NSIS 都必须从新的 `release-build/win-unpacked/` 重新生成 `assets/install-manifest.json`**，同步所有文件相对路径、大小与 `totalBytes`，然后重建外层向导。旧清单可能导致安装后核验失败或空间估算失准；更新版本时也须同步代码与打包配置中的版本、安装包路径。

## 实际安装流程

1. 用户编辑完整本地盘符路径，或浏览选择父目录（自动追加「工单风险桌宠」子目录）。默认位置为当前用户 `AppData/Local/Programs/risk-pet-app`。
2. 通过 `statfs` 查询所选目录或最近存在父目录的真实可用空间；需求按清单总字节数加 10% 估算。无法读取、空间不足或路径格式不合法时阻止安装。此估算不代表已覆盖临时解包的全部空间需求。
3. 用户阅读并勾选接受使用说明与隐私说明，主进程再次校验。说明以当前界面内文字为准。
4. 使用 `/S /currentuser /D=<所选路径>` 启动内嵌 NSIS。写入阶段没有真实百分比，使用不确定进度；安装进程成功退出后确认 `RiskPet.exe` 与 `resources/app.asar`，再逐项检查清单中的文件大小。
5. 核验全部通过才显示完成。用户可选择立即启动；开机启动默认关闭，勾选后在完成时写入当前用户 `HKCU/.../Run`。完成选项不会自动代替用户选择。

## 限制与排查

- 文件核验检查存在性与大小，不是内容哈希或签名校验。
- 当前目录验证支持本地盘符路径，不支持 UNC 或磁盘根目录。选择可写目录；写入权限错误由安装失败状态反馈。
- 安装中不能关闭向导；失败后可返回欢迎页更换路径重试。失败不保证自动回滚，实际卸载行为由标准安装包负责。
- 如提示文件不完整，检查内嵌 NSIS 是否存在；如核验失败，先核对清单与本次标准安装产物是否一致。
- 发布前仍需在目标 Windows 环境验证真实安装、带空格/中文路径、重装、失败恢复、启动与开机启动；当前预览不构成这些测试已通过的证据。

设计来源、色彩和状态规范见 `DESIGN.md`；参考与生成素材分别位于 `design-reference/` 和 `assets/`。

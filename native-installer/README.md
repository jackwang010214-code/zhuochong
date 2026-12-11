# 原生动画安装向导 0.9.7

此版本取代 `installer/` 中的旧 Electron 安装外壳。桌宠本体仍使用 Electron，两个角色的动画及帧率保持不变。

使用 Windows 自带 .NET Framework/WPF 绘制蓝金安装界面，内嵌一份 NSIS 安装载荷、插画、图标与校验清单，不再重复携带 Electron。支持选择本地安装盘、磁盘空间检查、使用/隐私说明、真实安装结果校验、立即启动与开机启动选择。

## 重建

在项目根目录依次执行：

1. `npm ci`
2. `npm run pack:win`
3. `python tools/build-installer-manifest.py`
4. PowerShell 执行 `./tools/build-native-setup.ps1`

生成 `native-release/RiskPet-0.9.7-Setup.exe`。编译器来自 Windows 的 .NET Framework64 目录，无需在用户电脑另装 Electron 运行时。XAML 与 C# 必须一起编译；每次重建底层载荷后重新生成清单。

## 防止双窗口

- 前台通过当前用户的命名互斥锁限制为单实例，重复启动只激活已有安装窗口。
- 后台使用 `/S /currentuser /riskpet-headless /D=目录`。专用标记在 NSIS 的 `preInit` 与 `customInit` 都强制 `SetSilent silent`，标准向导不作为第二套界面显示。
- `--probe-backend <目录>` 只运行实际编译载荷的初始化，不执行安装段；写出静默状态并监测该子进程可见窗口数。仅用于回归测试。
- `--preview --smoke-ui <目录>` 安全渲染四态截图，不安装、不写入开机启动。
- `--self-test <目录>` 检查真实 .NET 路径处理及资源清单。

解压阶段显示活动进度，校验阶段显示实际检查字节百分比。预览中的百分比只用于演示。未执行覆盖用户现有安装的安装、升级与卸载测试。

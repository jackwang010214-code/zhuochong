"""Collect only the final builds, source, and safe interactive preview."""
from pathlib import Path
import hashlib
import shutil
import zipfile

root = Path(__file__).resolve().parent.parent
version = '0.9.6'
out = root.parents[1] / 'outputs' / f'RiskPet-{version}'
out.mkdir(parents=True, exist_ok=True)

copies = {
    f'RiskPet-{version}-AnimatedSetup.exe': root / 'animated-release' / f'RiskPet-{version}-AnimatedSetup.exe',
    f'RiskPet-{version}-StandardSetup.exe': root / 'release-build' / f'RiskPet-{version}-win.exe',
    '安装动画预览.mp4': root / 'installer' / 'preview' / '安装动画预览.mp4',
    '软件检查记录.md': root / f'QA-{version}.md',
    '安装界面.png': root / 'installer' / 'preview' / 'welcome.png',
}
for name, source in copies.items():
    if not source.exists() or source.stat().st_size == 0:
        raise RuntimeError(f'Missing delivery: {source}')
    shutil.copy2(source, out / name)

intro = '''工单风险桌宠 0.9.6

推荐：双击 RiskPet-0.9.6-AnimatedSetup.exe，打开蓝金动画安装界面。
选择安装目录，阅读并勾选使用说明与隐私说明，再点击开始安装。
安装完成后可选择立即启动及开机启动。开机启动默认关闭。

RiskPet-0.9.6-StandardSetup.exe 是标准中文安装向导，作为备用；无需两个都装。
安装动画预览.mp4 是演示视频；视频的进度数字不代表真实安装时间。
交互预览.zip 解压后双击 index.html，可查看欢迎、安装中、完成和失败状态，不会安装软件。
源码.zip 包含完整源码、图片、安装脚本与测试，不包含依赖和任何本机存档。

本次 75 项自动测试通过。软件本体与安装界面的实际渲染回归已执行。
未覆盖你的旧版安装、升级、卸载或重启测试，详细范围见“软件检查记录.md”。
'''
(out / '先看我.txt').write_text(intro, encoding='utf-8-sig')

preview_zip = out / '交互预览.zip'
with zipfile.ZipFile(preview_zip, 'w', zipfile.ZIP_DEFLATED) as archive:
    for name in ['index.html', 'style.css', 'renderer.js']:
        archive.write(root / 'installer' / name, name)
    archive.write(root / 'installer' / 'assets' / 'welcome-art.png', 'assets/welcome-art.png')
    archive.writestr('说明.txt', '双击 index.html。此为交互预览，不读取磁盘空间、不安装软件。底部按钮切换状态，进度为演示值。')

source_zip = out / '源码.zip'
with zipfile.ZipFile(source_zip, 'w', zipfile.ZIP_DEFLATED, compresslevel=5) as archive:
    for folder in ['src', 'shared', 'assets', 'build', 'tests', 'tools', 'browser-extension', 'keyword-extension', 'installer']:
        for file in (root / folder).rglob('*'):
            if not file.is_file():
                continue
            relative = file.relative_to(root)
            if any(part in {'node_modules', '__pycache__', 'preview', '.qa', 'dist'} for part in relative.parts):
                continue
            archive.write(file, 'source/' + relative.as_posix())
    for name in ['package.json', 'package-lock.json', 'vite.config.js', '.gitignore', 'README.md', f'QA-{version}.md']:
        archive.write(root / name, 'source/' + name)

full_zip = out / f'工单风险桌宠-{version}-完整交付.zip'
with zipfile.ZipFile(full_zip, 'w', zipfile.ZIP_STORED, allowZip64=True) as archive:
    for file in list(out.iterdir()):
        if file.is_file() and file.name not in {full_zip.name, 'SHA256SUMS.txt'}:
            archive.write(file, f'工单风险桌宠-{version}/' + file.name)

for file in [preview_zip, source_zip, full_zip]:
    with zipfile.ZipFile(file) as archive:
        if archive.testzip() is not None:
            raise RuntimeError(f'ZIP integrity failure: {file}')
lines = []
for file in sorted(out.iterdir()):
    if file.is_file() and file.name != 'SHA256SUMS.txt':
        lines.append(hashlib.file_digest(file.open('rb'), 'sha256').hexdigest() + '  ' + file.name)
(out / 'SHA256SUMS.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
print(out)
for file in out.iterdir():
    if file.is_file():
        print(file.name, file.stat().st_size)

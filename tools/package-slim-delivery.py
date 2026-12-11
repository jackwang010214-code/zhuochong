from pathlib import Path
import shutil
import zipfile
import hashlib
import json

root = Path(__file__).resolve().parent.parent
out = root.parents[1] / 'outputs' / 'RiskPet-0.9.7'
out.mkdir(parents=True, exist_ok=True)
for source, name in [
    (root/'native-release/RiskPet-0.9.7-Setup.exe', 'RiskPet-0.9.7-Setup.exe'),
    (root/'QA-0.9.7.md', '双窗口修复与体积检查.md'),
    (root/'native-qa/screens/welcome.png', '安装界面.png'),
    (root/'native-qa/probe-post-init/probe.json', '静默探测结果.json'),
    (root/'native-qa/single-instance.json', '单实例检查结果.json'),
    (root/'native-qa/release-self-test/self-test.json', '原生自检结果.json')]:
    if not source.exists() or source.stat().st_size == 0:
        raise RuntimeError(f'Missing artifact: {source}')
    shutil.copy2(source, out/name)

(out/'先看我.txt').write_text('''工单风险桌宠 0.9.7

请先关闭旧版 0.9.6 的安装窗口，再双击 RiskPet-0.9.7-Setup.exe。
这是本版唯一安装入口，无需再运行普通安装向导。

新版保留蓝金插画安装界面，改用 Windows 原生窗口，去掉重复的 Electron 运行时。
安装包约 123 MB，比上一版约 242 MB 减小约 49%。两个桌宠动画及帧率保持不变。
可选择本地安装盘、查看磁盘空间、选择立即启动和开机启动。

已验证：后台 NSIS 完整初始化后仍为静默且无可见窗口；重复打开前台仅保留一个实例。
没有覆盖当前电脑旧版进行真实安装、升级、卸载或重启测试。详见检查记录。

源码.zip 内 root README 和 native-installer/README.md 说明如何重建。
源码中的 installer/ 为旧版 HTML 预览/回归夹具，当前发行使用 native-installer/。
''',encoding='utf-8-sig')

source_zip=out/'源码.zip'
with zipfile.ZipFile(source_zip,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as archive:
    for folder in ['src','shared','assets','build','native-installer','installer','tests','tools','browser-extension','keyword-extension']:
        for item in (root/folder).rglob('*'):
            if not item.is_file(): continue
            relative=item.relative_to(root)
            if any(part in {'node_modules','__pycache__','preview','dist'} for part in relative.parts): continue
            archive.write(item,'source/'+relative.as_posix())
    for name in ['package.json','package-lock.json','vite.config.js','.gitignore','README.md','QA-0.9.6.md','QA-0.9.7.md']:
        archive.write(root/name,'source/'+name)

bundle=out/'工单风险桌宠-0.9.7-完整交付.zip'
with zipfile.ZipFile(bundle,'w',zipfile.ZIP_STORED,allowZip64=True) as archive:
    for item in out.iterdir():
        if item.is_file() and item.name not in {bundle.name,'SHA256SUMS.txt'}:
            archive.write(item,'工单风险桌宠-0.9.7/'+item.name)
for item in [source_zip,bundle]:
    with zipfile.ZipFile(item) as archive:
        if archive.testzip() is not None:raise RuntimeError(str(item))
checks=[]
for item in sorted(out.iterdir()):
    if item.is_file() and item.name!='SHA256SUMS.txt':
        with item.open('rb') as stream: checks.append(hashlib.file_digest(stream,'sha256').hexdigest()+'  '+item.name)
(out/'SHA256SUMS.txt').write_text('\n'.join(checks)+'\n',encoding='utf-8')
print(out)
for item in out.iterdir():
    if item.is_file(): print(item.name,item.stat().st_size)

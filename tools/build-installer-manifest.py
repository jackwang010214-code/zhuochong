"""Run after rebuilding the native NSIS package and before building its UI shell."""
from pathlib import Path
import json

root = Path(__file__).resolve().parent.parent
unpacked = root / 'release-build' / 'win-unpacked'
if not (unpacked / 'RiskPet.exe').exists():
    raise SystemExit('Build the desktop app with npm run pack:win first.')
files = [{'path': item.relative_to(unpacked).as_posix(), 'size': item.stat().st_size}
         for item in unpacked.rglob('*') if item.is_file()]
target = root / 'installer' / 'assets' / 'install-manifest.json'
target.write_text(json.dumps({'files': files, 'totalBytes': sum(item['size'] for item in files)}, ensure_ascii=False), encoding='utf-8')
print(f'{len(files)} files -> {target}')

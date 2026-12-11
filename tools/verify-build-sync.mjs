// 检查安装包是否与当前源码同步。
//
//   node tools/verify-build-sync.mjs            # 检查（默认）
//   node tools/verify-build-sync.mjs --write    # 打包并复制 exe 之后，写入源码指纹
//
// 判定方式：
//   1. 有指纹文件（安装包/build-info.json）时，比对源码内容指纹（不是时间戳）；
//   2. 没有指纹文件时，退回时间戳比较（旧包）；
//   3. 无论哪种方式，安装包/exe 缺失都算不同步。
import {readdirSync, readFileSync, statSync, existsSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join, dirname, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const writeMode = process.argv.includes('--write');

// 会打进安装包的目录/文件（plugins 通过 extraResources 打包，必须一起监控）
const WATCH_DIRS = [
  'src',
  'shared',
  'assets/ui',
  'assets/pet',
  'assets/skins/pet',
  'browser-extension',
  'keyword-extension',
  'build'
];
const WATCH_FILES = ['package.json', 'vite.config.js'];
// 不打进安装包的东西（与 package.json 的 files/extraResources 过滤保持一致）
const SKIP_DIR = /(^|[\\/])(node_modules|dist|\.git|samples|tests|__pycache__)([\\/]|$)/;
const SKIP_FILE = /\.(log|pyc)$/;
const SKIP_REL = new Set(['browser-extension/package.json']);

function collect(dir, out) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (SKIP_DIR.test(full)) continue;
    const rel = relative(root, full).replace(/\\/g, '/');
    if (SKIP_REL.has(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) collect(full, out);
    else if (!SKIP_FILE.test(name)) out.push({rel, full, mtime: st.mtimeMs});
  }
}

const files = [];
for (const dir of WATCH_DIRS) collect(join(root, dir), files);
for (const name of WATCH_FILES) {
  const full = join(root, name);
  if (!existsSync(full)) continue;
  files.push({rel: name, full, mtime: statSync(full).mtimeMs});
}
files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

const hash = createHash('sha256');
for (const file of files) {
  hash.update(file.rel);
  hash.update('\0');
  hash.update(readFileSync(file.full));
  hash.update('\0');
}
const fingerprint = hash.digest('hex');
const newest = files.reduce((acc, file) => (file.mtime > acc.mtime ? file : acc), {rel: '', mtime: 0});

const version = pkg.version;
const artifact = join(root, 'dist', `RiskPet-${version}-win.exe`);
const shipped = join(root, '..', 'installer', `RiskPet-${version}-win.exe`);
const stampFile = join(root, '..', 'installer', 'build-info.json');

console.log(`源码指纹: ${fingerprint.slice(0, 16)}…（${files.length} 个文件）`);
console.log(`最新改动: ${new Date(newest.mtime).toLocaleString('zh-CN')} → ${newest.rel}`);

if (writeMode) {
  if (!existsSync(shipped)) {
    console.log(`\n[错误] 安装包目录里没有 RiskPet-${version}-win.exe，先把打好的 exe 复制过去再 --write。`);
    process.exit(1);
  }
  const stamp = {
    version,
    artifact: `RiskPet-${version}-win.exe`,
    fingerprint,
    fileCount: files.length,
    builtAt: new Date().toISOString(),
    artifactSize: statSync(shipped).size,
    artifactMtime: statSync(shipped).mtime.toISOString()
  };
  writeFileSync(stampFile, `${JSON.stringify(stamp, null, 2)}\n`, 'utf8');
  console.log(`\n已写入指纹: ${stampFile}`);
  console.log('[结论] 已记录当前源码指纹；以后改代码再跑本脚本就能直接判出安装包是否过期。');
  process.exit(0);
}

let stale = false;
let stamped = false;
if (existsSync(stampFile)) {
  try {
    const stamp = JSON.parse(readFileSync(stampFile, 'utf8'));
    stamped = true;
    const same = stamp.fingerprint === fingerprint;
    console.log(`安装包指纹: ${String(stamp.fingerprint || '').slice(0, 16)}…（${stamp.fileCount || '?'} 个文件，${stamp.builtAt || '时间未知'}）`);
    if (!same) {
      console.log('—— 与当前源码不一致：源码在打包之后又改过');
      stale = true;
    } else {
      console.log('—— 与当前源码一致（按内容比对）');
    }
  } catch {
    stamped = false;
  }
}

for (const [label, file] of [['dist 产物', artifact], ['安装包目录', shipped]]) {
  if (!existsSync(file)) {
    console.log(`${label.padEnd(10)}: 不存在（${label === '安装包目录' ? '需要复制打好的 exe' : '本地打包中间产物，可忽略'}）`);
    if (label === '安装包目录') stale = true;
    continue;
  }
  if (stamped) continue;
  // 没有指纹文件时才用时间戳兜底
  const mtime = statSync(file).mtimeMs;
  const diff = Math.round((newest.mtime - mtime) / 60000);
  if (mtime < newest.mtime) {
    console.log(`${label.padEnd(10)}: ${new Date(mtime).toLocaleString('zh-CN')} —— 比源码旧 ${diff} 分钟`);
    stale = true;
  } else {
    console.log(`${label.padEnd(10)}: ${new Date(mtime).toLocaleString('zh-CN')} —— 不早于源码`);
  }
}

if (!stamped && !stale) {
  console.log('提示: 还没有 build-info.json，本次是按时间戳判断的（把旧文件拷回来会误判）。');
  console.log('      打包并复制 exe 后执行一次：node tools/verify-build-sync.mjs --write');
}

if (stale) {
  console.log('\n[结论] 安装包不是当前源码的产物，发给下一个人会是旧应用。');
  console.log('        修复: cd source && npm run pack:win');
  console.log('              复制 dist\\RiskPet-<版本>-win.exe 到 installer\\');
  console.log('              node tools/verify-build-sync.mjs --write');
  process.exit(1);
}
console.log('\n[结论] 安装包与源码同步，可以对外分发。');

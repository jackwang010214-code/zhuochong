# 关键词窗宠 v0.1.0

网页里养一只窗宠。你自己设定关键词，它扫描当前页面的可见文字；命中就把所有位置用框标出来，
窗宠跳一下、弹出气泡说一句话，点气泡可以逐个跳到下一处。没有命中时，它就在角落待机、可以被拖动。

按你给的那张渲染图抠的窗宠形象，Chromium 全系（Chrome / Edge / Brave / Opera / Vivaldi / 360、QQ 极速模式）
直接可用，另附一份 Firefox 版本。

![测试页效果](screenshots/01-测试页.png)

## 安装

### Chromium（Chrome / Edge / 360 极速模式 …）
1. 地址栏打开 `edge://extensions`（或 `chrome://extensions`）
2. 打开右上角「开发者模式」
3. 点「加载解压缩的扩展」，选择 `关键词窗宠/dist/chromium` 目录
4. 把图标固定到工具栏

### Firefox
1. 地址栏打开 `about:debugging#/runtime/this-firefox`
2. 「临时载入附加组件」→ 选择 `关键词窗宠/dist/firefox/manifest.json`
3. 长期安装需要 Mozilla 签名，临时载入重启浏览器后失效

## 用起来

- **工具栏图标**：总开关、本页命中数、暂停 30 分钟、隐藏/显示窗宠形象、进入设置
- **设置页**：增删关键词、单独停用某个词、恢复默认 13 个词、解除站点屏蔽
- **设置页 → 窗宠形象**：一键隐藏或显示网页里的窗宠形象；隐藏后关键词照样会被框出来
- **设置页 → 大小**：拖滑块在 72–200 px 之间调，或者点「小 / 标准 / 大」；调完立刻生效
- **窗宠右键**：跳到下一处 / 暂停 30 分钟 / 在这个网站隐藏 / 关键词设置 / 收起窗宠
- **拖动窗宠**：位置会记住，下次打开还在那儿

第一版预置的关键词：自杀、起诉、曝光、Tiktok、抖音、微博、快手、政府、警察、警、报警、跳楼、天台。

## 行为约定

- 只识别网页里**可见的普通文字**：不识别图片/视频/画布里的字，不读输入框，不覆盖桌面其他程序
- 英文忽略大小写（`Tiktok` 能命中 `TIKTOK`），中文按原文包含匹配
- 一段文字被 `<b>`、`<span>` 切开了也能命中（同一行内拼接匹配）
- 包含关系的词只框最长的那段：命中「警察」后不再重复框「警」
- 同一关键词在同一页面只提醒一次；之后页面新增内容只更新高亮和数量，不再弹气泡
- 隐藏窗宠形象只影响显示，扫描、框选、命中统计照常工作；状态存在本地，换页面也保持
- 窗宠大小限定在 72–200 px（宽），超出范围会自动夹到边界；缩放后如果跑出屏幕会自动收回来
- 页面动态更新后会自动重扫（防抖 + 最短间隔 900ms）
- 全部处理在本机完成，不发起任何网络请求

## 目录

```
关键词窗宠/
├─ manifest.json            Chromium 清单（源码目录可直接加载）
├─ manifest.firefox.json    Firefox 清单（打包时改名成 manifest.json）
├─ src/
│  ├─ config.js             默认关键词、存储层（chrome.storage / localStorage 兜底）
│  ├─ pet.js                窗宠 UI（Shadow DOM、动画、气泡、菜单、拖动）
│  ├─ content.js            扫描、匹配、框选、提醒队列、设置同步
│  ├─ options.html/css/js   设置页
│  └─ popup.html/js         工具栏弹窗
├─ assets/pet-body.png      窗宠透明底图（202×356）
├─ icons/                   16/32/48/128 图标
├─ dev/page.html            本地测试页（含跨节点、大小写、隐藏文字、输入框、动态加载）
├─ tools/build.mjs          打包到 dist/chromium 与 dist/firefox
├─ tools/cdp-test.mjs       用 CDP 驱动真实浏览器做自动验收
└─ dist/                    打包产物
```

## 开发

```powershell
# 打包（产出 dist/chromium、dist/firefox）
node tools/build.mjs

# 不装扩展，直接预览（起一个静态服务器后打开）
python -m http.server 8765 --directory .
# http://127.0.0.1:8765/dev/page.html?local=1&debug=1

# 自动验收（先带调试端口启动浏览器）
msedge --headless=new --remote-debugging-port=9222 `
  --user-data-dir=%TEMP%\kwpet --load-extension=<...>\dist\chromium `
  "http://127.0.0.1:8765/dev/page.html?kwpetdebug=1"
node tools/cdp-test.mjs "http://127.0.0.1:8765/dev/page.html?kwpetdebug=1" shot.png
```

`cdp-test.mjs` 会检查：命中数与框数、滚动后框位偏差、点「下一处」是否跳转、右键菜单、暂停是否生效。

## 换形象

窗宠是「底图 + 面罩高亮层」两层结构：

1. 换掉 `assets/pet-body.png`（建议透明 PNG，宽高比 202:356 左右）
2. 如果面罩位置变了，改 `src/pet.js` 顶部的 `VISOR` 比例（当前值记录在 `素材/pet-meta.json`）

抠图脚本在 `素材/抠图.py`（原图 `素材/窗宠参考图.jpg`），可以重跑。

## 已知限制 / 下一步

- 图片、视频、画布里的文字不识别（要加 OCR）
- 跨段落的关键词不拼接命中（避免把无关文字连起来）
- 不统计全站/历史命中，只统计当前页面
- 还没做词表导入导出、按站点配置不同词表、自定义提示语
- Safari 未做（需要 macOS + Xcode 转换），手机浏览器基本不支持扩展

## 相关文档

- `docs/keyword-pet-dev-handover.docx`：从立项到当前版本的完整开发流程、当前进度、代码地图、接手须知（给其他开发人员看的版本）
- 生成脚本：`docs/gen_doc.py`（改完文档内容后重跑即可）

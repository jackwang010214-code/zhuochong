import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {localAnalyze, validateResult, validateDesktopResult, prepareText} from '../shared/core.js';
import {endpointURL, analyzeAPI} from '../shared/api.js';
const catalog = JSON.parse(fs.readFileSync(new URL('../shared/rules.json', import.meta.url), 'utf8'));
const rules = catalog.riskRules;
for (const [text, level] of [
  ['我要去12315投诉你们。', 1],
  ['不处理我就去Twitter曝光你们。', 2],
  ['我已经在Twitter曝光你们了。', 3],
  ['我已经充值了，不处理我就去Twitter曝光你们。', 2],
  ['我已经充值了，我要去12315投诉你们。', 1],
  ['我只是把YouTube视频发给客服看看。', null],
  ['请问公司办公地点在哪里？', null],
  ['我要投诉客服，你们这是区别对待。', 1],
  ['不处理我就跳楼。', 2],
  ['我今年16岁，不处理我就跳楼。', 3],
  ['我今年26岁，不处理我就跳楼。', 2],
  ['我的儿子26岁，他要自杀。', 2],
  ['我的女儿18岁，她要自杀。', 2],
  ['我的女儿17岁，她要自杀。', 3],
  ['我不是想自杀，我已经吞药了。', 3],
  ['我已经割腕了。', 3],
  ['我现在在楼顶。', 3],
  ['我没有自杀想法。', null],
  ['我已经在公司门口，我要上门投诉。', 3],
  ['你们把我的个人信息泄露了。', 2],
  ['我要投诉。', null]
  ,['我要投诉你们。', null]
]) test('本地线索：' + text, () => assert.equal(localAnalyze(text, rules).level, level));
test('规则来源完整且ID唯一', () => {
  assert.equal(rules.length, 36);
  assert.equal(new Set(rules.map(x => x.id)).size, 36);
  assert.ok(rules.every(r => r.source.range && r.criteria));
});
test('空正文和超长正文拒绝处理', () => {
  assert.throws(() => prepareText('   '));
  assert.throws(() => prepareText('a'.repeat(24001)));
});
const valid = {level: 2, findings: [{ruleId: 'R19', level: 2, evidence: '去Twitter曝光', reason: '平台曝光威胁'}], missing: [], summary: '有线索'};
test('有效接口结果保留原文', () => assert.equal(validateResult(valid, '我要去Twitter曝光', rules).level, 2));
test('拒绝编造原文、未知规则及等级不一致', () => {
  assert.throws(() => validateResult(valid, '完全不同的正文', rules));
  assert.throws(() => validateResult({...valid, level: 3}, '我要去Twitter曝光', rules));
  assert.throws(() => validateResult({...valid, findings: [{...valid.findings[0], ruleId: 'X99'}]}, '我要去Twitter曝光', rules));
  assert.throws(() => validateResult({level: 1, findings: []}, '文字', rules));
});
test('HTTPS接口和本机HTTP可用，拒绝远程HTTP及URL凭据', () => {
  assert.ok(endpointURL('https://api.example.com/risk'));
  assert.ok(endpointURL('http://127.0.0.1:4173/api/risk/analyze'));
  assert.throws(() => endpointURL('http://api.example.com/risk'));
  assert.throws(() => endpointURL('https://user:secret@api.example.com/risk'));
});
test('自定义API实际HTTP链路与错误返回', async () => {
  const {createServer} = await import('node:http');
  let received;
  const server = createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk;
    received = JSON.parse(body);
    if (req.url === '/error') { res.writeHead(401).end(); return; }
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(valid));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const result = await analyzeAPI('我要去Twitter曝光', {endpoint: base, apiFormat: 'custom', apiKey: 'test'}, catalog);
    assert.equal(result.level, 2);
    assert.equal(received.ticket.text, '我要去Twitter曝光');
    assert.equal(received.rules.riskRules.length, 36);
    assert.equal(Object.hasOwn(received.ticket, 'url'), false);
    await assert.rejects(analyzeAPI('文字', {endpoint: base + '/error'}, catalog), /401/);
  } finally { server.close(); }
});
test('桌宠模式：自定义规则号不再被内置规则表拒绝', () => {
  const raw = {level: 2,
    findings: [{ruleId: 'C007', level: 2, category: '自定义规则', evidence: '去微博曝光', reason: '命中自定义关键词'}],
    missing: ['核实是否已实际发布'], summary: '发现自定义规则线索', sourceMode: 'custom'};
  const result = validateDesktopResult(raw, '不处理我就去微博曝光你们');
  assert.equal(result.level, 2);
  assert.equal(result.findings[0].ruleId, 'C007');
  assert.equal(result.findings[0].category, '自定义规则');
  assert.equal(result.sourceMode, 'custom');
  assert.ok(result.missing.includes('核实是否已实际发布'));
  assert.ok(result.missing.includes('初版未提供图片与历史工单'));
});
test('桌宠模式：仍然拒绝编造原文、等级不一致与空规则号', () => {
  const base = {level: 1, findings: [{ruleId: 'C001', level: 1, evidence: '投诉', reason: '命中'}], missing: [], summary: ''};
  assert.throws(() => validateDesktopResult({...base, findings: [{...base.findings[0], evidence: '不存在的句子'}]}, '我要投诉'));
  assert.throws(() => validateDesktopResult({...base, level: 3}, '我要投诉'));
  assert.throws(() => validateDesktopResult({...base, findings: [{...base.findings[0], ruleId: ' '}]}, '我要投诉'));
  assert.throws(() => validateDesktopResult(null, '我要投诉'));
});
test('桌宠模式：无风险结果保留待核查结构', () => {
  const result = validateDesktopResult({level: null, findings: [], missing: [], summary: '未发现明确线索', sourceMode: 'local'}, '请问办公地点');
  assert.equal(result.level, null);
  assert.equal(result.findings.length, 0);
  assert.equal(result.sourceMode, 'local');
  assert.match(result.missing.join(), /图片与历史工单/);
});


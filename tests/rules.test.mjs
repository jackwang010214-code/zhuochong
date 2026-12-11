import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseRuleDocument, customAnalyze, docxToText, normalizeLevel} from '../src/rules.js';

const text = `一级
关键词：投诉，监管
条件：客户明确表示要向监管投诉。

二级
关键词：曝光，媒体
条件：客户威胁要在社交平台曝光。`;

test('文本规则：按等级段落识别条件和关键词', () => {
  const rules = parseRuleDocument(text, 'rules.txt');
  assert.equal(rules.length, 2);
  assert.equal(rules[0].level, 1);
  assert.equal(rules[0].keywords.includes('投诉'), true);
  assert.match(rules[0].criteria, /监管投诉/);
  assert.equal(rules[1].level, 2);
  assert.equal(rules[1].keywords.includes('曝光'), true);
});

test('JSON 与 CSV 规则可导入', () => {
  const json = parseRuleDocument(JSON.stringify({rules: [
    {id: 'A1', level: '三级', category: '人身安全', criteria: '出现轻生威胁', keywords: ['轻生', '跳楼']}
  ]}), 'rules.json');
  assert.equal(json.length, 1);
  assert.equal(json[0].level, 3);
  const csv = parseRuleDocument('id,level,category,criteria,keywords\nB1,二级,媒体曝光,客户威胁曝光,曝光;媒体', 'rules.csv');
  assert.equal(csv.length, 1);
  assert.equal(csv[0].level, 2);
  assert.deepEqual(csv[0].keywords, ['曝光', '媒体']);
});

test('docx 解压与正文提取', () => {
  const buffer = readFileSync(new URL('./fixtures/sample-rules.docx', import.meta.url));
  const plain = docxToText(buffer);
  assert.match(plain, /关键词/);
  const rules = parseRuleDocument(plain, 'sample-rules.docx');
  assert.equal(rules.length, 2);
  assert.equal(rules[0].level, 1);
  assert.match(rules[0].criteria, /监管投诉/);
});

test('自定义规则按关键词提醒并给出原文证据', () => {
  const rules = parseRuleDocument(text, 'rules.txt');
  const result = customAnalyze('我要去12315投诉你们，还要找监管。', rules);
  assert.equal(result.level, 1);
  assert.equal(result.findings.length, 1);
  assert.match(result.findings[0].evidence, /投诉/);
  assert.equal(result.sourceMode, 'custom');
  const none = customAnalyze('请问办公地点在哪里？', rules);
  assert.equal(none.level, null);
});

test('等级标准化与空文档拒绝', () => {
  assert.equal(normalizeLevel('三级'), 3);
  assert.equal(normalizeLevel('2级'), 2);
  assert.equal(normalizeLevel('L3'), null);
  assert.throws(() => parseRuleDocument('   ', 'empty.txt'));
});

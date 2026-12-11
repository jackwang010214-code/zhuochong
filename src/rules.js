import {inflateRawSync} from 'node:zlib';

const LEVELS = {一级: 1, 二级: 2, 三级: 3, '1级': 1, '2级': 2, '3级': 3, 1: 1, 2: 2, 3: 3};
const LEVEL_WORDS = /(一级|二级|三级|[123]级|level\s*[123])/i;

export function normalizeLevel(value) {
  if (typeof value === 'number') return [1, 2, 3].includes(value) ? value : null;
  const text = String(value ?? '').trim();
  return LEVELS[text] ?? LEVELS[text.toLowerCase()] ?? null;
}

function keywordsOf(value) {
  if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean);
  return String(value ?? '').split(/[、,，;；|]/).map(item => item.trim()).filter(item => item.length >= 2);
}

function clean(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function makeRule(index, raw, fallbackLevel = null) {
  const level = normalizeLevel(raw.level) ?? fallbackLevel;
  if (!level) return null;
  const criteria = clean(raw.criteria || raw.condition || raw.description || raw.desc || '');
  const keywords = keywordsOf(raw.keywords || raw.triggers || raw.keyword);
  if (!criteria && !keywords.length) return null;
  return {
    id: clean(raw.id || '').slice(0, 24) || 'C' + String(index + 1).padStart(3, '0'),
    level,
    category: clean(raw.category || raw.title || raw.type || '自定义规则').slice(0, 40) || '自定义规则',
    criteria: criteria.slice(0, 800),
    keywords: [...new Set(keywords)].slice(0, 12),
    enabled: raw.enabled !== false
  };
}

function parseJSON(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : (data.rules || data.riskRules || []);
  return list.map((item, index) => makeRule(index, item)).filter(Boolean);
}

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  if (rows.length < 2) return [];
  const header = rows[0].map(item => item.trim().toLowerCase());
  const pick = (names) => header.findIndex(item => names.includes(item));
  const idAt = pick(['id', '编号', '规则id']);
  const levelAt = pick(['level', '等级', '风险等级']);
  const categoryAt = pick(['category', '分类', '类别', '类型']);
  const criteriaAt = pick(['criteria', 'condition', '条件', '说明', '描述']);
  const keywordsAt = pick(['keywords', 'keyword', '关键词', '触发词']);
  return rows.slice(1).map((cells, index) => makeRule(index, {
    id: idAt >= 0 ? cells[idAt] : '',
    level: levelAt >= 0 ? cells[levelAt] : '',
    category: categoryAt >= 0 ? cells[categoryAt] : '',
    criteria: criteriaAt >= 0 ? cells[criteriaAt] : cells.join(' '),
    keywords: keywordsAt >= 0 ? cells[keywordsAt] : ''
  })).filter(Boolean);
}

function extractKeywords(criteria) {
  const explicit = criteria.match(/(?:关键词|关键字|触发词)\s*[:：]\s*([^\n。；;]+)/);
  const quoted = [...criteria.matchAll(/[“"【]([^”"】]{2,12})[”"】]/g)].map(match => match[1]);
  const pieces = explicit ? explicit[1].split(/[、,，;；|]/) : [];
  const candidates = [...pieces, ...quoted,
    ...criteria.split(/[、，,；;。\n]/).map(item => item.trim())];
  return [...new Set(candidates)]
    .map(item => item.replace(/^(条件|场景|说明|触发词|关键词)\s*[:：]?/, '').trim())
    .filter(item => item.length >= 2 && item.length <= 12 && !LEVEL_WORDS.test(item))
    .filter(item => !/^(如果|客户|出现|涉及|需要|可以|应当|以及|或者|并且|以及|可能|进行|表示)$/.test(item))
    .slice(0, 10);
}

function parseText(text) {
  const lines = text.split(/\r?\n/);
  const sections = [];
  let level = null;
  let category = '';
  let buffer = [];
  const flush = () => {
    if (buffer.length) sections.push({level, category, lines: buffer});
    buffer = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^#{1,6}\s*(.+)$/);
    if (heading) {
      const headingLevel = normalizeLevel(heading[1]);
      if (headingLevel) { flush(); level = headingLevel; category = ''; continue; }
      flush();
      category = heading[1].replace(/[:：]$/, '').slice(0, 24);
      continue;
    }
    const levelLine = line.match(/^(一级|二级|三级|[123]级)\s*$/);
    if (levelLine) { flush(); level = normalizeLevel(levelLine[1]); category = ''; continue; }
    if (/^(关键词|关键字|触发词)\s*[:：]/.test(line)) { buffer.push(line); continue; }
    if (line.length <= 24 && /[:：]$/.test(line)) { category = line.replace(/[:：]$/, ''); continue; }
    buffer.push(line);
  }
  flush();
  const rules = [];
  for (const section of sections) {
    const keywordLines = section.lines.filter(line => /^(关键词|关键字|触发词)\s*[:：]/.test(line));
    const sharedKeywords = keywordsOf(keywordLines.map(line => line.replace(/^[^:：]+[:：]/, '')).join('、'));
    const body = section.lines.filter(line => !keywordLines.includes(line));
    const bullets = body.filter(line => /^([-*•]|\d+[.、])\s+/.test(line));
    const make = (lines) => {
      const criteria = lines.map(line => line.replace(/^([-*•]|\d+[.、])\s+/, '')).join(' ').slice(0, 800);
      const rule = makeRule(rules.length, {
        level: section.level || normalizeLevel(criteria.match(LEVEL_WORDS)?.[0]) || 2,
        category: section.category || '自定义规则',
        criteria,
        keywords: sharedKeywords.length ? sharedKeywords : extractKeywords(criteria)
      });
      if (rule) rules.push(rule);
    };
    if (bullets.length >= 1 && body.some(line => !/^([-*•]|\d+[.、])\s+/.test(line)) === false) {
      for (const bullet of bullets) make([bullet]);
    } else {
      make(body.length ? body : keywordLines);
    }
  }
  return rules;
}

export function parseRuleDocument(text, fileName = '') {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const name = String(fileName || '').toLowerCase();
  if (!source.trim()) throw new Error('规则文档是空的。');
  try {
    if (name.endsWith('.json') || /^\s*[[{]/.test(source)) return parseJSON(source);
    if (name.endsWith('.csv')) return parseCSV(source);
  } catch (error) {
    throw new Error('规则文件解析失败：' + error.message);
  }
  return parseText(source);
}

export function customAnalyze(text, rules) {
  const sentences = text.split(/[\n。！？!?；;，,]/).map(item => item.trim()).filter(Boolean);
  const findings = [];
  for (const rule of rules.filter(item => item.enabled !== false)) {
    const keyword = (rule.keywords || []).find(word => word && text.includes(word));
    if (!keyword) continue;
    if (findings.some(item => item.ruleId === rule.id)) continue;
    const evidence = sentences.find(item => item.includes(keyword)) || keyword;
    findings.push({
      ruleId: rule.id,
      level: rule.level,
      category: rule.category,
      evidence: evidence.slice(0, 240),
      reason: (rule.criteria || '命中自定义规则关键词。').slice(0, 300)
    });
  }
  findings.sort((a, b) => b.level - a.level);
  const level = findings.length ? findings[0].level : null;
  return {
    level, findings,
    missing: ['自定义规则库仅按关键词命中，语义条件仍需人工核实', '未核实图片与历史工单'],
    summary: level ? '发现需要核实的自定义规则线索。' : '自定义规则未命中关键词，仍需人工核查。',
    sourceMode: 'custom', notice: '自定义规则库：关键词辅助提醒，不能替代人工判级。', reviewRequired: true
  };
}

function xmlText(xml) {
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n\n')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function unzipEntry(buffer, target) {
  let eocd = -1;
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65558); index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) { eocd = index; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 docx 文件。');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (name === target) {
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const data = buffer.subarray(start, start + compressedSize);
      return method === 8 ? inflateRawSync(data) : data;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('docx 中未找到正文。');
}

export function docxToText(buffer) {
  return xmlText(unzipEntry(buffer, 'word/document.xml').toString('utf8')).trim();
}

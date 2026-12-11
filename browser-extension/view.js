export function element(tag, text, parent, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}
export function showResult(container, result) {
  container.replaceChildren();
  const heading = element('div', '', container, 'result-heading severity-' + (result.level || 0));
  element('div', result.level ? '疑似' + ['', '一级', '二级', '三级'][result.level] + '风险' : '待人工核查', heading, 'result-title l' + (result.level || 0));
  const sourceLabel = {api: 'API识别', custom: '自定义规则', local: '本地规则'}[result.sourceMode] || '本地规则';
  element('p', sourceLabel + ' · 需要人工确认', heading, 'muted');
  element('p', result.summary, container);
  for (const f of result.findings) {
    element('h3', f.category + ' · ' + f.ruleId, container);
    element('blockquote', f.evidence, container);
    element('p', f.reason, container);
  }
  if (result.missing?.length) {
    element('h3', '需要核实', container);
    const list = element('ul', '', container);
    result.missing.forEach(x => element('li', x, list));
  }
}
export async function send(type, extra = {}) {
  const reply = await chrome.runtime.sendMessage({type, ...extra});
  if (!reply?.ok) throw new Error(reply?.error || '插件没有响应，请重试。');
  return reply.data;
}

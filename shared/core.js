export const RULE_VERSION = '2026-11-25-draft.1';
export const LIMIT = 24000;
export const BASE_NOTICE = '初版辅助预警；图片、历史来单、身份证明尚未自动核实。';
function mentionsMinor(text) {
  if (/我(?:是|还)?未成年|(?:孩子|儿子|女儿|当事人|玩家)(?:是|还)?未成年/.test(text)) return true;
  const ages = text.matchAll(/(?:我(?:的)?(?:孩子|儿子|女儿)|我(?:今年)?)[^。\n，,]{0,8}?(?<!\d)(\d{1,3})岁/g);
  return [...ages].some(match => Number(match[1]) < 18);
}
export function prepareText(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('未读取到工单正文，请选择客户正文区域，或粘贴文字。');
  if (value.length > LIMIT) throw new Error('正文超过24000字，请缩小读取区域；本次未发送识别请求。');
  return value.replace(/\r\n/g, '\n').trim();
}
export function localAnalyze(input, rules) {
  const text = prepareText(input);
  const sentences = text.split(/[\n。！？!?；;，,]|但是|但我|不过我/).map(s => s.trim()).filter(Boolean);
  const findings = [];
  const missing = new Set(['未核实图片与历史工单']);
  const add = (id, evidence, reason) => {
    if (findings.some(f => f.ruleId === id)) return;
    const r = rules.find(x => x.id === id);
    if (!r) return;
    findings.push({ruleId: id, level: {一级: 1, 二级: 2, 三级: 3}[r.level], category: r.category, evidence, reason});
  };
  const minor = mentionsMinor(text);
  for (const s of sentences) {
    const denial = /(?:没有|不会|并非|不是|不想|不打算|没想过|未曾).{0,6}(?:自杀|轻生|跳楼|割腕|吞药|曝光|上门|投诉)/.test(s);
    const life = /自杀|轻生|跳楼|割腕|吞药|不想活|不活了|活不下去|(?:我|孩子|儿子|女儿).{0,6}(?:在楼顶|在天台)/.test(s);
    if (life && !denial) {
      if (/已经.{0,4}(?:割腕|吞药|自残|跳楼)|(?:正在|刚刚|刚|已).{0,3}(?:割腕|吞药|自残)|(?:我|孩子|儿子|女儿).{0,6}(?:在楼顶|在天台)/.test(s))
        add('R01', s, '描述正在实施、已经实施，或身处楼顶；需立即核实并联系班组长。');
      else if (minor) add('R08', s, '正文同时出现明确未成年信息和轻生线索，需核实是否同一当事人。');
      else {
        add('R18', s, '出现轻生或条件性生命威胁，尚未确认实际行动。');
        missing.add('核实当事人年龄及当前是否已采取行动；未成年或已实施可能涉及三级');
      }
    }
    const exposure = /曝光|公开揭露|发帖揭露|爆料/.test(s);
    if (exposure && !denial) {
      if (/已(?:经)?(?:在|向)?(?:Twitter|Facebook|YouTube|Instagram|discord|推特|脸书|网上|网络|媒体|记者).{0,8}(?:曝光|爆料)|已(?:经)?(?:曝光|爆料|发帖)|(?:曝光|爆料)(?:过|了)|正在直播/i.test(s)) {
        add('R05', s, '描述已经投诉或曝光；链接、平台与实际行动仍待核实。');
        missing.add('核实曝光是否针对本公司及是否已实际发布');
      } else if (/Twitter|Facebook|YouTube|Instagram|discord|推特|脸书|社交平台|网上|网络|媒体|记者/i.test(s))
        add(/BUG/i.test(s) ? 'R20' : 'R19', s, '出现面向社交平台或媒体的曝光威胁，未说明已经实施。');
    }
    if (/(?:12315|消协|工信部|通管局|法院|信访|监管|监督机构)/.test(s) && /投诉|举报|起诉/.test(s) && !denial) {
      if (/已(?:经)?(?:向|在|去)?(?:12315|消协|工信部|通管局|法院|信访|监管|监督机构).{0,10}(?:投诉|举报|起诉)|受理|立案|起诉了|投诉了/.test(s)) {
        add('R05', s, '描述已向第三方投诉或起诉；需核实是否针对本公司。');
        missing.add('核实第三方投诉主体与实际行动');
      } else add('R32', s, '明确提及投诉机构或法律途径，未说明已采取行动。');
    }
    if (/公司|办事处/.test(s) && /上门|来.{0,4}找|到.{0,4}讨|在.{0,4}门口|在.{0,4}楼下|去.{0,4}路上/.test(s) && !denial) {
      if (/已经|正在|我在|到了|路上/.test(s)) add('R04', s, '有上门投诉语境且描述已行动；需核实所在位置。');
      else add('R36', s, '有上门投诉意图，未确认已采取行动。');
    }
    if (/投诉/.test(s) && /GM|PONY|总办领导|公司高层/i.test(s) && !denial) {
      add('R07', s, '明确提及向高层投诉；需要核实具体身份和指向。');
      missing.add('核实投诉对象是否为本公司相应高层');
    }
    if (/投诉(?:你(?!们)|客服|服务)|我要投诉.{0,6}客服/.test(s) && !denial) {
      add('R33', s, '明确投诉客服或服务。');
      if (/编号|工号/.test(s)) missing.add('投诉客服编号口径存在冲突：请班组长确认是否单独计级');
    }
    if (/主播|大V|网红|博主/.test(s) && /我(?:是|有)|我是|本人/.test(s)) {
      add('R34', s, '出现特殊身份声明，初版不能核实主页或身份证明。');
      missing.add('核实特殊身份及是否已经曝光；可能影响等级');
    }
    if (/(?:隐私|个人信息|资料).{0,12}(?:泄露|外泄|泄漏)|(?:你们|公司).{0,8}(?:泄露|外泄).{0,8}(?:信息|隐私|资料)/.test(s))
      add('R27', s, '出现质疑个人信息因公司泄露的线索，需核实责任主体。');
    if (/为什么.{0,16}(?:主播|大V|VIP).{0,12}(?:可以|能).{0,12}(?:我|我们).{0,6}(?:不行|不能)|区别对待/.test(s))
      add('R30', s, '出现差别服务待遇的具体诉求。');
    if (/店大欺客|诱导消费|霸王条款|圈钱跑路/.test(s) && /你们|公司|游戏|活动|充值/.test(s))
      add('R31', s, '出现与具体业务或公司有关的权益类不满。');
    if (mentionsMinor(s) && /色情|性诱导|抑郁群|自杀群/.test(s))
      add('R08', s, '出现未成年受到不良影响的线索，需核实具体情形。');
    if (/抑郁症|病情|住院/.test(s) && /游戏|产品/.test(s) && /导致|引起|复发|加重/.test(s))
      add('R16', s, '描述产品影响导致心理或生理伤害，需核实因果描述。');
    if (/游戏/.test(s) && /导致.{0,10}(?:离婚|家暴|离家出走)|因.{0,6}游戏.{0,10}(?:离婚|家暴|离家出走)/.test(s))
      add('R17', s, '出现游戏相关家庭关系或人文关怀线索。');
    if (/黄|赌|毒|宗教/.test(s) && /举报|管不管|处理/.test(s))
      missing.add('举报内容、媒介、有效证据和既有处罚需核实；本地版不对附件自动定级');
    if (/频繁|第.{0,3}次|第.{0,3}单|来单|工单/.test(s))
      missing.add('高频来单需历史归档记录，不能从本单文字独立判定');
  }
  findings.sort((a, b) => b.level - a.level);
  const level = findings.length ? findings[0].level : null;
  if (minor && level && level < 3) missing.add('存在未成年信息：需核实与风险当事人的关联，可能涉及三级');
  return {level, findings, missing: [...missing], summary: level ? '发现需要核实的风险线索。' : '本地规则未命中明确线索，覆盖有限，仍需人工核查。', sourceMode: 'local', notice: BASE_NOTICE, reviewRequired: true};
}
export function validateResult(raw, text, rules) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.findings)) throw new Error('API响应格式不正确：缺少findings数组。');
  if (raw.findings.length > 36) throw new Error('API返回的风险项过多。');
  const findings = raw.findings.map(f => {
    const rule = rules.find(r => r.id === f.ruleId);
    if (!rule || ![1, 2, 3].includes(f.level)) throw new Error('API返回了未知规则或无效等级。');
    if (typeof f.evidence !== 'string' || !f.evidence.trim() || !text.includes(f.evidence)) throw new Error('API证据不是工单原文，请检查接口。');
    if (typeof f.reason !== 'string' || !f.reason.trim()) throw new Error('API缺少判定理由。');
    return {ruleId: f.ruleId, level: f.level, category: rule.category, evidence: f.evidence, reason: f.reason.slice(0, 1000)};
  }).sort((a, b) => b.level - a.level);
  const level = findings.length ? findings[0].level : null;
  if (raw.level !== level) throw new Error('API总等级与风险明细不一致，请检查接口。');
  const missing = Array.isArray(raw.missing) ? raw.missing.filter(x => typeof x === 'string').slice(0, 20) : [];
  return {level, findings, missing: [...new Set([...missing, '初版未提供图片与历史工单'])], summary: typeof raw.summary === 'string' ? raw.summary.slice(0, 1000) : '请核实识别结果。', sourceMode: 'api', notice: BASE_NOTICE, reviewRequired: true};
}
// 桌宠模式专用：结果由同一台电脑上的桌宠按它当前生效的规则表（可能是自定义规则）算出，
// 插件只做结构与原文一致性校验，不能拿内置规则号去否定它。
export function validateDesktopResult(raw, text) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.findings)) throw new Error('桌宠返回格式不正确：缺少findings数组。');
  if (raw.findings.length > 36) throw new Error('桌宠返回的风险项过多。');
  const findings = raw.findings.map(item => {
    if (!item || typeof item !== 'object') throw new Error('桌宠返回的风险项格式不正确。');
    if (typeof item.ruleId !== 'string' || !item.ruleId.trim()) throw new Error('桌宠返回的风险项缺少规则编号。');
    if (![1, 2, 3].includes(item.level)) throw new Error('桌宠返回了无效的风险等级。');
    if (typeof item.evidence !== 'string' || !item.evidence.trim() || !text.includes(item.evidence)) throw new Error('桌宠返回的证据不是工单原文，请重试或检查规则库。');
    if (typeof item.reason !== 'string' || !item.reason.trim()) throw new Error('桌宠返回的风险项缺少判定理由。');
    return {
      ruleId: item.ruleId.slice(0, 24),
      level: item.level,
      category: typeof item.category === 'string' && item.category.trim() ? item.category.slice(0, 40) : '未分类',
      evidence: item.evidence,
      reason: item.reason.slice(0, 1000)
    };
  }).sort((a, b) => b.level - a.level);
  const level = findings.length ? findings[0].level : null;
  if (raw.level !== level) throw new Error('桌宠返回的总等级与风险明细不一致。');
  const missing = Array.isArray(raw.missing) ? raw.missing.filter(x => typeof x === 'string').slice(0, 20) : [];
  return {
    level,
    findings,
    missing: [...new Set([...missing, '初版未提供图片与历史工单'])],
    summary: typeof raw.summary === 'string' ? raw.summary.slice(0, 1000) : '请核实识别结果。',
    sourceMode: ['local', 'custom', 'api'].includes(raw.sourceMode) ? raw.sourceMode : 'local',
    notice: typeof raw.notice === 'string' && raw.notice ? raw.notice.slice(0, 200) : BASE_NOTICE,
    reviewRequired: true
  };
}

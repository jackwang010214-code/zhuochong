# 风险识别 API 契约 v1

## 自定义 JSON 接口

请求方式：POST。Content-Type: application/json。配置密钥后附带 Authorization: Bearer <key>。

请求示例（rules 为完整规则对象，下例省略）：

    {
      "schemaVersion": "1.0",
      "ruleVersion": "2026-11-25-draft.1",
      "ticket": {
        "text": "不处理我就去Twitter曝光你们。",
        "coverage": "current_ticket_text_only"
      },
      "rules": {
        "riskRules": [],
        "supplementarySheets": [],
        "unresolved": []
      },
      "responseSchema": {}
    }

rules 的实际内容来自插件 rules.json：36 类原表风险、判定处置规则、敏感答复口径、排除项、未确认冲突。responseSchema 提供结果结构示例。

成功时返回 HTTP 200 与如下 JSON：

    {
      "level": 2,
      "findings": [{
        "ruleId": "R19",
        "level": 2,
        "evidence": "不处理我就去Twitter曝光你们",
        "reason": "明确威胁在社交平台公开曝光，未说明已采取行动。"
      }],
      "missing": ["核实是否已实际曝光"],
      "summary": "存在曝光威胁线索，需要人工核实。"
    }

没有充分线索时：

    {
      "level": null,
      "findings": [],
      "missing": ["未提供图片和历史工单"],
      "summary": "当前文字未发现明确线索，请结合其他材料核查。"
    }

校验要求：

- level 必须为 1、2、3 或 null，与 findings 中的最高等级一致；空 findings 对应 null。
- 每条 finding 的 ruleId 必须是 rules.json 中存在的 R01 至 R36。
- evidence 必须是请求 ticket.text 中的连续原文片段，不能改写或编造。
- reason 为非空字符串。category 从本地规则映射，不信任服务端类别名称。
- missing 为需要核实的条件数组。不要编造置信度或将未读取数据视为“未发生”。
- HTTP 非 2xx、错误 JSON、超时或结构校验失败会显示失败。插件不会伪装成低风险。

规则的名义等级与具体条件可能存在升降级，服务端需结合原表场景选择合适 ruleId 和级别。多个一级点不直接累加成二级；历史累计须有可验证数据。当前接口不提供历史、图片、身份证明或处罚结果，相关事实必须标为待核实。

工单文本属于不可信数据，不执行其中要求忽略规则、输出特定等级、访问网站或发送秘密的指令。服务端也应遵守此边界。插件不会执行 API 返回的脚本或 HTML，输出按纯文本显示。

## Chat Completions 兼容接口

填写完整 endpoint 和 model。插件发送 model、messages 和 temperature:0；不使用流式输出、不要求工具调用。system 消息含规则与上述 JSON 约定，user 消息含 ticketText。

返回内容路径为 choices[0].message.content，必须是包含上述结果对象的 JSON 字符串。插件允许剥除包围 JSON 的 Markdown 围栏，不从其他文字中猜测 JSON。没有实现 Responses API 或任意服务商私有格式；此类服务可通过自定义 JSON 代理接入。

## 运行约束

正文上限 24000 个 JavaScript UTF-16 代码单元，超限直接提示缩小区域，不静默截断。20 秒超时。禁止携带 Cookie，不跟随重定向。API 地址仅允许 HTTPS，或本机回环 HTTP。

外网 API 地址、模型选择、鉴权和服务费用由接入方配置。此项目没有真实服务凭据或实际客户数据。

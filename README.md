# Turn Cost · 本轮消耗额度

Per-turn cost estimates for DeepSeek Harness Web. Reads provider-reported usage; no balance API, billing, extra model calls or network access.

![Example breakdown](docs/preview.svg)

## 会话费用 / Session cost

在官方 DSH Web 0.4.1-alpha.2 中点击输入框下方的 Token 用量，再展开「会话累计」查看明细。精简模式下点击缓存命中率。插件使用同一份 Token 数据，费用只统计已结束的轮次。未识别到原生用量控件或已有其他替换时，保留独立费用入口。停用插件即可恢复原控件。

Open the Token usage control below the composer, then expand Session total. In compact mode open the cache hit reading. This plugin replaces the stock usage control through the composer dock and reads the original token counts. Costs cover completed turns only. Unsupported or competing controls keep a separate cost entry. No host patch is required.

## 使用

在 DSH Web（基线 0.3.0-rc.4 / 0.4.1-alpha.2）中安装插件并刷新。点击消息操作栏的数据库图标查看费用；缺少消息关联时通过轮尾入口查看。按 Esc 或点击外部可关闭。不改变内置 Token 统计。

增强版 DSH 中，费用按钮优先注册到 `conversation.chat.trailing-actions`，位于时间前最右侧（分支与用量之后、时钟之前）；该槽不可用时退回 `conversation.chat.assistant-actions`（位置靠后，在复制操作之后）。子智能体悬浮窗的 `subagent.catalog.metric` 槽按子会话独立估价，只读取该子会话的用量，不合并父会话合计。这些入口仅在 DSH 提供对应槽位时显示；老版 DSH 缺少这些能力时不注册入口，也不改变 DSH 的基础行为。

CodeBuddy（`codebuddy`、`codebuddy_intl`）上报的积分与 API 参考费用分开显示，不混算、不互相替代。缺失、部分已知（partial）或未结算（unsettled）的积分显示为“积分未知”或“部分已知”，不会被当作免费或 0 积分；只有官方上报已结算且状态为已知时才显示具体积分（含 0 积分）。API 等值仍按本插件价格表独立估算。旧会话中缺失的上报记录不会自动回填。

仅作本地估算，不读取余额、不拦截请求、不向外部发送数据，不代表账单、订阅额度或服务商最终扣款。插件读取会话结算事件，按次使用 DSH 已归一化的用量；独立子会话各自统计。缺失用量、无法识别模型或未知价格不会显示虚假的零价。

## Usage

Install the plugin in DSH Web (baseline 0.3.0-rc.4 / 0.4.1-alpha.2) and refresh. Click the database icon in the message action bar to view costs; use the turn-tail entry when a message association is unavailable. Press Esc or click outside to close. Built-in token statistics are unchanged.

On enhanced DSH builds, the cost button registers to `conversation.chat.trailing-actions` first, at the far right before the clock (after branch and usage); when that slot is unavailable it falls back to `conversation.chat.assistant-actions`, which sits further back after copy. The sub-agent floating window's `subagent.catalog.metric` slot estimates each child session independently from that child's own usage, without merging the parent total. These entries appear only when the installed DSH provides the slots; older DSH versions without them keep their base behavior and receive no extra UI.

CodeBuddy (`codebuddy`, `codebuddy_intl`) reported credits are shown separately from API reference costs; the two are never combined or substituted. Missing, partial, or unsettled credits are labeled as unknown or partial and are never treated as free or zero credits; a numeric credit value (including 0) appears only when the provider reports it as known and settled. API equivalent costs remain an independent estimate from this plugin's price table. Old sessions with no recorded report are not backfilled automatically.

Local estimates only: no balance API, request interception, or outbound data, and not a bill, subscription quota, or final provider charge. The plugin reads session settlement events and uses DSH-normalized usage per call; independent child sessions are counted separately. Missing usage, unrecognized models, or unknown prices never produce a fake zero price.

## 单价和时间

**GPT / Codex**：按 [OpenAI API 标准文本价格](https://developers.openai.com/api/docs/pricing/) 的 2026-12-30 快照估算，支持 `codex`、`deck-codex`、`openai`、`openai-codex` 和 `openai-official` 下的[已收录模型](src/openai.js)。这是等值估算，不是订阅费用、余额或实扣。GPT-6.3 Astra 每百万缓存命中、未命中、输出分别为 $0.40 / $8 / $40；单次请求输入（含缓存）超过 272,000 时，整次请求对应 $0.80 / $16 / $60。不同币种不相加，不假定优先、批量或其他折扣。缓存写入的保留时长未知时不猜单价。GPT 历史按此参考快照回算，并非历史账单。

**DeepSeek** 参考价仅对 `deepseek-official` 下的 `deepseek-flash`、`deepseek-v4-flash`、`deepseek-v4-flash-vision-exp`、`deepseek-v4.1-flash` 生效，自 2026-09-10 12:00（北京时间）起按缓存命中、未命中、输出分别 0.04 / 2 / 8 元每百万 tokens 估算。模型别名和实际价格由供应商决定，使用前请核对。周一至周五 09:00–12:00、14:00–18:00（左闭右开）为高峰，其余半价。节假日用 `holidays` 指定，不联网同步日历。参考了 [dsh-credits](https://github.com/AnLifeX/dsh-credits) 的分时参考价。

在插件配置 `pricingJson` 中填写一个 JSON 对象（默认 `{}`）。精确的 provider + modelId 自定义价格优先；可用 `endpointId` 限定有明确端点标识的记录。不要填密钥、URL 或账号。示例数值仅用于说明：

```json
{
  "models": [{
    "provider": "example", "modelId": "assistant-v1", "currency": "CNY",
    "cacheHitInputPerMillion": "0.04", "cacheMissInputPerMillion": "2",
    "outputPerMillion": "8", "timePolicy": "deepseek",
    "version": "example-1", "effectiveFrom": "2026-10-01T00:00:00+08:00"
  }],
  "timePolicies": {"deepseek": {
    "timeZone": "Asia/Shanghai", "peakWindows": [["09:00", "12:00"], ["14:00", "18:00"]],
    "offPeakMultiplier": "0.5", "holidays": ["2026-10-01"]
  }}
}
```

- 未设置 `timePolicy` 的自定义模型使用全天单价。缓存写入需要 `cacheWritePerMillion`。价格字符串使用十进制；支持 CNY 和 USD，不换汇。跨模型或跨时段分组，部分有价时只报已知小计。
- 缓存信息缺失时按未命中估算；推理已包含在输出时不再重复计算。上下文比例是最后一次调用的估算，不是整轮费用对应的累计 tokens，压缩后可能与实时上下文不同。
- 不使用模型选择器回算历史。按会话记录中的实际路由标记（若有）或消息来源匹配；旧记录、没有报告路由的转发和缺少时间信息的重试可能无法准确归属。使用请求步骤或重试开始时间近似调用时间。
- 价格按时间点查找。调整价格时请用 `effectiveTo` 关闭旧时段，再添加带 `effectiveFrom` 的新版本并保留旧记录；直接覆盖费率或时间策略将改变历史估算。

## Development

Node.js 22+ · `node --test` for offline tests; `npm pack --ignore-scripts` for packaging. No build step. MIT.

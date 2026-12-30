# Turn Cost · 本轮消耗额度

Per-turn cost estimates for DeepSeek Harness Web. Reads provider-reported usage; no balance API, billing, extra model calls or network access.

![Example breakdown](docs/preview.svg)

## 使用

在 DSH Web（以 0.3.0-rc.4 为基线）的插件管理中安装本仓库或 Releases 的固定版本 `.tgz`，启用后刷新页面。无需 API Key。每轮结束后在回复末尾展开费用卡片，输入框下方可查看最近一轮。提供原生 `conversation.chat.turnCost` 插槽的客户端将其嵌在详细模式的 Token 面板内；标准客户端使用独立的轮尾和输入框扩展位。无需修改 DSH 安装目录。

仅作本地估算，不读取余额、不拦截请求、不向外部发送数据，不代表账单、订阅额度或服务商最终扣款。插件读取会话结算事件，按次使用 DSH 已归一化的用量；独立子会话各自统计。缺失用量、无法识别模型或未知价格不会显示虚假的零价。

## 单价和时间

默认参考价仅对 `deepseek-official` 下的 `deepseek-flash`、`deepseek-v4-flash`、`deepseek-v4-flash-vision-exp`、`deepseek-v4.1-flash` 生效，自 2026-09-10 12:00（北京时间）起按缓存命中、未命中、输出分别 0.04 / 2 / 8 元每百万 tokens 估算。模型别名和实际价格由供应商决定，使用前请核对。周一至周五 09:00–12:00、14:00–18:00（左闭右开）为高峰，其余半价。节假日用 `holidays` 指定，不联网同步日历。参考了 [dsh-credits](https://github.com/AnLifeX/dsh-credits) 的分时参考价。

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

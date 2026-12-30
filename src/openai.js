// OpenAI Standard text prices, USD / 1M tokens. Snapshot: 2026-12-30.
// https://developers.openai.com/api/docs/pricing.md
// [cached, uncached, output, ...optional long context rates in the same order]
const prices = new Map([
  ["gpt-6.3-astra", ["0.40","8.00","40.00","0.80","16.00","60.00"]],
  ["gpt-6.2-sol", ["0.10","2.00","10.00","0.20","4.00","15.00"]],
  ["gpt-6.1-terra", ["0.05","1.00","5.00","0.10","2.00","7.50"]],
  ["gpt-6-luna", ["0.01","0.10","0.50","0.02","0.20","0.75"]],
  ["gpt-6.2-astra", ["0.40","8.00","40.00","0.80","16.00","60.00"]],
  ["gpt-6-astra", ["1.00","10.00","50.00","2.00","20.00","75.00"]],
  ["gpt-6.1-sol", ["0.10","2.00","10.00","0.20","4.00","15.00"]],
  ["gpt-6-sol", ["0.20","2.00","10.00","0.40","4.00","15.00"]],
  ["gpt-5.6-sol", ["0.50","5.00","30.00","1.00","10.00","45.00"]],
  ["gpt-5.6-terra", ["0.20","2.00","12.00","0.40","4.00","18.00"]],
  ["gpt-5.6-luna", ["0.02","0.20","1.20","0.04","0.40","1.80"]],
  ["gpt-5.5", ["0.50","5.00","30.00","1.00","10.00","45.00"]],
  ["gpt-5.5-pro", [null,"30.00","180.00",null,"60.00","270.00"]],
  ["gpt-5.4", ["0.25","2.50","15.00","0.50","5.00","22.50"]],
  ["gpt-5.4-pro", [null,"30.00","180.00",null,"60.00","270.00"]],
  ["gpt-5.4-mini", ["0.075","0.75","4.50"]],
  ["gpt-5.4-nano", ["0.02","0.20","1.25"]],
  ["gpt-5.2", ["0.175","1.75","14.00"]],
  ["gpt-5.2-pro", [null,"21.00","168.00"]],
  ["gpt-5.1", ["0.125","1.25","10.00"]],
  ["gpt-4.1", ["0.50","2.00","8.00"]],
  ["gpt-4.1-mini", ["0.10","0.40","1.60"]],
  ["gpt-4o", ["1.25","2.50","10.00"]],
  ["gpt-4o-mini", ["0.075","0.15","0.60"]],
  ["gpt-5.3-codex", ["0.175","1.75","14.00"]],
])
const providers = new Set(['codex', 'deck-codex', 'openai', 'openai-official', 'openai-codex'])

export function openAIQuote({ provider, model, endpointId, usage }) {
  if (!providers.has(provider) || (endpointId && endpointId !== provider)) return null
  const row = prices.get(model)
  if (!row || !Number.isSafeInteger(usage?.inputTokens)) return null
  // Include cached tokens once. Tiering applies to one request, never the turn total.
  const parts = usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
  const input = Number.isSafeInteger(usage.totalTokens) && Number.isSafeInteger(usage.outputTokens)
    ? Math.max(parts, usage.totalTokens - usage.outputTokens) : parts
  const tiered = row.length === 6
  const long = tiered && input > 272_000
  const [hit, miss, output] = long ? row.slice(3) : row
  const version = 'OpenAI Standard · 2026-12-30' + (!tiered ? '' : long ? ' · >272k' : ' · ≤272k')
  return { rate: { currency: 'USD', version, cacheHitInputPerMillion: hit,
    cacheMissInputPerMillion: miss, outputPerMillion: output },
    period: 'flat', multiplier: '1', source: 'reference' }
}

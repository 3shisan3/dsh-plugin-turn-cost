import { billing } from './platform.js'

// Persist only settlement statistics. Prices are derived, never checkpointed.
export function createProjection(estimateTurn, config = {}) {
  const views = new WeakMap()
  const childViews = new WeakMap()
  function summarize(turn, calls) {
    const { usage, contextWindow } = calls.at(-1)
    const result = { turn: Number(turn), ...estimateTurn(calls, config) }
    const platformBilling = calls.at(-1).platformBilling
    if (platformBilling) result.platformBilling = platformBilling
    const messageId = calls.findLast(call => call.messageId != null)?.messageId
    if (messageId != null) result.messageId = messageId
    // Historical estimate: contextPressure prompt sample, plus output; public API lacks replay-time surface deltas.
    if (Number.isFinite(usage?.inputTokens) && Number.isFinite(usage.outputTokens)) {
      result.contextTokens = usage.inputTokens + usage.outputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
    }
    result.contextEstimated = result.contextTokens !== undefined
    if (contextWindow > 0) result.contextWindow = contextWindow
    return result
  }
  function view({ turns, latest, children }) {
    if (!views.has(turns)) {
      const rows = Object.entries(turns).map(([id, calls]) => [id, summarize(id, calls)])
      views.set(turns, { turns: Object.fromEntries(rows), ...(latest == null ? {} : { latest }) })
    }
    let value = views.get(turns)
    if (latest != null && !value.summary) {
      value = { ...value, summary: estimateTurn(Object.values(turns).flat(), config) }
      views.set(turns, value)
    }
    if (!children) return value
    if (!childViews.has(children)) childViews.set(children, new WeakMap())
    const cache = childViews.get(children)
    if (!cache.has(value)) cache.set(value, { ...value, children })
    return cache.get(value)
  }
  function apply(state, { type, data, time }) {
    if (type === 'user/message') {
      const source = data.source
      if (source?.kind !== 'subagent-settled') return state
      const id = source.senderSessionId
      if (typeof id !== 'string' || !id.trim() || id in Object.prototype || Object.hasOwn(state.children ?? {}, id)) return state
      const platformBilling = billing(source.platformBilling)
      if (platformBilling?.creditStatus !== 'partial') return state
      return { ...state, children: { ...state.children, [id]: { platformBilling } } }
    }
    if (type === 'request/context') return { ...state, window: data.contextWindow ?? null }
    if (type === 'step/start' || type === 'llm/retry-started') {
      return { ...state, active: { turn: data.turn, step: data.step, time }, sampled: false }
    }
    if (type === 'turn/end') {
      const { turn } = data
      let next = state.pending?.turn === turn ? state.pending.calls : undefined
      if (!next) return { turns: state.turns, latest: state.latest, window: state.window, children: state.children }
      const platformBilling = billing(data.platformBilling)
      if (platformBilling && next.every(call => call.provider === platformBilling.provider)) {
        next = [...next.slice(0, -1), { ...next.at(-1), platformBilling }]
      }
      const turns = { ...state.turns, [turn]: next }
      const cached = views.get(state.turns)
      if (cached) views.set(turns, { latest: turn, turns: { ...cached.turns, [turn]: summarize(turn, next) } })
      return { turns, latest: turn, window: state.window, children: state.children }
    }
    const message = type === 'assistant/message'
    if (!message && type !== 'assistant/attempt') return state
    const { turn, step } = data
    const same = state.active?.turn === turn && state.active.step === step
    const calls = state.pending?.turn === turn ? state.pending.calls : []
    const replace = same && state.sampled
    const prior = replace ? calls.at(-1) : undefined
    const sample = (message ? data.usage : undefined) ?? data.stream?.findLast(
      record => record.type === 'chunk' && record.chunk.type === 'usage',
    )?.chunk.usage ?? prior?.usage
    const fields = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'totalTokens']
    const usage = sample && Object.fromEntries(fields.filter(k => Number.isSafeInteger(sample[k])).map(k => [k, sample[k]]))
    const actual = sample?.actualRoute ?? (prior?.actual ? prior : undefined)
    const route = actual?.provider && actual.model ? actual : message ? data.message?.source : undefined
    const active = same ? state.active : { turn, step }
    const call = { actual: !!actual, provider: route?.provider, model: route?.model, endpointId: route?.endpointId,
      ...(message && data.message?.id != null ? { messageId: data.message.id } : {}),
      startedAt: actual?.startedAt ?? active.time, contextWindow: actual ? actual.contextWindow : state.window, usage }
    const next = [...(replace ? calls.slice(0, -1) : calls), call]
    return { ...state, pending: { turn, calls: next }, active, sampled: true }
  }
  return { key: 'turnCost', stateVersion: 4, init: () => ({ turns: {} }), apply, wire: { view } }
}

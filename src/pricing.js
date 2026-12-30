import { openAIQuote } from './openai.js'

const flash = new Set(['deepseek-v4.1-flash', 'deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp'])
const reference = {
  currency: 'CNY', version: '2026-09-10', timePolicy: 'deepseek',
  cacheHitInputPerMillion: '0.04', cacheMissInputPerMillion: '2', outputPerMillion: '8',
}

function active(rate, at) {
  const { effectiveFrom: start, effectiveTo: end } = rate
  if (start == null && end == null) return true
  return Number.isFinite(at) && (start == null || at >= timestamp(start)) && (end == null || at < timestamp(end))
}

function timestamp(value) {
  return typeof value === 'number' ? value : Date.parse(value)
}

function schedule(name, policies, at) {
  if (!name) return { period: 'flat', multiplier: '1' }
  const policy = Object.hasOwn(policies, name) ? policies[name] : undefined
  if ((!policy && name !== 'deepseek') || !Number.isFinite(at)) return null
  const { timeZone = 'Asia/Shanghai', holidays = [], offPeakMultiplier = '0.5',
    peakWindows = [['09:00', '12:00'], ['14:00', '18:00']] } = policy ?? {}
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/
  if (!Array.isArray(holidays) || !Array.isArray(peakWindows) || !peakWindows.every(w =>
    Array.isArray(w) && clock.test(w[0]) && (clock.test(w[1]) || w[1] === '24:00') && w[0] < w[1])) return null
  let parts
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', year: 'numeric',
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  } catch {
    return null // Invalid zone or timestamp: never use the machine's local clock.
  }
  const { weekday, year, month, day, hour, minute } = Object.fromEntries(parts.map(p => [p.type, p.value]))
  const time = `${hour}:${minute}`
  const peak = !['Sat', 'Sun'].includes(weekday) && !holidays.includes(`${year}-${month}-${day}`)
    && peakWindows.some(([from, to]) => from <= time && time < to)
  return peak ? { period: 'peak', multiplier: '1' } : { period: 'offPeak', multiplier: String(offPeakMultiplier) }
}

export function lookup(call, { models = [], timePolicies = {} }) {
  const { provider, model, endpointId, startedAt } = call
  if (!provider || !model) return null
  const matches = models.filter(m => m?.provider === provider && m.modelId === model
    && (!m.endpointId || m.endpointId === endpointId) && active(m, startedAt))
  const specific = matches.filter(m => m.endpointId)
  const candidates = specific.length ? specific : matches
  let rate = candidates[0]
  if (candidates.length > 1) return null
  if (!rate && model.startsWith('gpt-')) return openAIQuote(call)
  if (!rate && (!endpointId || endpointId === 'deepseek-official') && provider === 'deepseek-official' && flash.has(model) && Number.isFinite(startedAt)
    && startedAt >= Date.parse('2026-09-10T12:00:00+08:00')) rate = reference
  if (!rate || !['CNY', 'USD'].includes(rate.currency)) return null
  const timing = schedule(rate.timePolicy, timePolicies, startedAt)
  return timing && { rate, ...timing, source: rate === reference ? 'reference' : 'custom' }
}

export function billing(data) {
  const { provider, status, credits, settled, currency } = data ?? {}
  if (provider !== 'codebuddy' && provider !== 'codebuddy_intl') return
  const unknown = { provider, creditStatus: 'unknown', settled: false }
  if (currency !== undefined && currency !== 'credits') return unknown
  if (!Number.isFinite(credits) || credits < 0 || credits > Number.MAX_SAFE_INTEGER) return unknown
  if (status === 'known' && settled === true) return { provider, creditStatus: status, credits: String(credits), settled }
  if (status === 'partial' && settled === false) return { provider, creditStatus: status, credits: String(credits), settled }
  return unknown
}

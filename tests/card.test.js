import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const tail = 'conversation.chat.turnTail', native = 'conversation.chat.turnCost', dock = 'conversation.composer.dock'
function load(names, lang = 'zh', control = {}) {
  let module, dict
  const slots = {}
  const waiting = new Map(), live = new Map(), declared = new Set(names)
  control.add = n => {
    declared.add(n)
    if (waiting.has(n) && !live.has(n)) live.set(n, waiting.get(n)())
  }
  control.drop = n => { declared.delete(n); live.get(n)?.(); live.delete(n) }
  control.stop = () => { waiting.clear(); for (const n of live.keys()) control.drop(n) }
  runInNewContext(code, { queueMicrotask, window: { __ModuleLoader__: { load: m => { module = m } } } })
  assert.equal(module.id, 'dsh-plugin-turn-cost')
  const createElement = (tag, props, ...children) => {
    if (typeof tag === 'function') return tag(props)
    control.nodes?.push({ tag, props: props ?? {}, children })
    return `<${tag}>${children.flat().filter(x => x !== false).join('')}</${tag}>`
  }
  module.factory(id => { assert.equal(id, 'react'); return { createElement, Fragment: 'fragment', useState: () => [true], useLayoutEffect() {}, useRef() {} } }).apply({
    effect: fn => fn(), locale: { register: (_, texts) => { dict = texts[lang] } },
    slots: { ...control.registry, spec: n => declared.has(n), inject(n, fn) {
      assert.ok(!waiting.has(n)); waiting.set(n, fn)
      if (declared.has(n)) control.add(n)
    }, register(options, render) {
      const { name, order } = options
      if (name === dock) control.registration = options
      assert.ok(declared.has(name) && !slots[name])
      if (name.endsWith('-actions')) assert.equal(order, 100)
      slots[name] = props => render({ t: k => dict[k], ...props })
      return () => { delete slots[name] }
    } },
  })
  return slots
}
test('late declarations, replacement, fallback and unload', async () => {
  const old = 'conversation.chat.assistant-actions', next = 'conversation.chat.trailing-actions'
  const metric = 'subagent.catalog.metric', host = {}
  const app = load([old, dock], 'zh', host)
  await Promise.resolve()
  for (const n of [metric, next, native]) host.add(n)
  assert.deepEqual(Object.keys(app).sort(), [metric, next, native].sort())
  for (const n of [metric, next, native]) host.drop(n)
  await Promise.resolve()
  assert.deepEqual(Object.keys(app).sort(), [old, dock].sort())
  for (const n of [metric, next, native]) host.add(n)
  host.stop()
  host.add(tail)
  await Promise.resolve()
  assert.deepEqual(app, {})
})
const data = { totalTokens: 1, totalCost: '0.000001', currency: 'CNY', contextTokens: 2, contextWindow: 8,
  groups: [{ period: 'offPeak', source: 'reference', model: 'demo', currency: 'CNY', multiplier: '0.5', cacheUnavailable: true,
    rows: [{ kind: 'miss', tokens: 1, unitPrice: '1', amount: '0.000001' }], totalCost: '0.000001' }] }
const props = { turn: { turn: 0 }, useProjection(key) { assert.equal(key, 'turnCost'); return { latest: 0, turns: { 0: data }, summary: data } } }
test('legacy and missing slots', () => {
  assert.deepEqual(load([]), {})
  const app = load([tail, dock])
  assert.match(app[dock](props), /会话累计/)
  assert.doesNotMatch(app[dock](props), /最近一轮/)
  assert.match(app[tail](props), /demo.*空闲.*半价.*单价.*0.000001.*缺少缓存拆分.*上下文估算.*25[.]0%/)
  assert.equal(app[tail]({ ...props, turn: { turn: 2 } }), null)
})
const billing = { provider: 'codebuddy', creditStatus: 'known', settled: true, credits: '0.00' }
test('only settled known zero is explicit, even without groups', () => {
  const show = (fields, extra = {}) => load([native])[native]({ turn: 0, placement: 'summary',
    useProjection: () => ({ turns: { 0: { ...extra, platformBilling: { ...billing, ...fields } } } }) })
  assert.match(show({}), /本轮 0 积分/)
  const partialZero = show({ creditStatus: 'partial', settled: false })
  assert.match(partialZero, /已上报0积分[(]不完整[)]/)
  assert.doesNotMatch(partialZero, /免费|本轮 0 积分/)
  for (const fields of [{ settled: false }, { creditStatus: 'unknown' }, { credits: '0e1' }, { credits: 0 }]) {
    const html = show(fields, { ...data, totalCost: '0' })
    assert.match(html, /积分未知.*API 等值/)
    assert.doesNotMatch(html, /免费|0 积分/)
  }
  assert.match(show({ creditStatus: 'partial', credits: '1.23456789' }), /部分已知 1.23456789 积分/)
})
test('child metric isolates native and external totals', () => {
  const name = 'subagent.catalog.metric'
  const metric = load([name])[name]
  const childProjectionValues = { turnCost: { summary: data } }
  const parentProjectionValues = { turnCost: { children: { x: { platformBilling: { ...billing, provider: 'codebuddy_intl' } } } } }
  const args = { childId: 'x', childProjectionValues, parentProjectionValues }
  assert.match(metric(args), /子会话.*API 等值/)
  assert.match(metric({ ...args, external: true }), /子会话 0 积分/)
  assert.equal(metric({ ...args, external: true, childId: 'y' }), null)
})
test('prefer trailing actions without duplicating controls', () => {
  const old = 'conversation.chat.assistant-actions', name = 'conversation.chat.trailing-actions'
  const app = load([old, name, tail])
  assert.equal(app[old], undefined)
  const args = { ...props, messageId: 'x', useProjection: () => ({ turns: { 0: { messageId: 'x', platformBilling: billing } } }) }
  assert.match(app[name](args), /本轮 0 积分/)
  assert.equal(app[tail](args), null)
})
test('native controls remain unique', () => {
  const app = load([native, tail, dock], 'en')
  assert.equal(app[dock], undefined)
  assert.match(app[tail]({ ...props, nativeUsage: true }), /<button>/)
  assert.equal(app[native]({ ...props, turn: 0, placement: 'summary' }), '<span>Estimated cost ¥0.00000100</span>')
  assert.match(app[native]({ ...props, placement: 'latest' }), /Session total/)
  assert.doesNotMatch(app[native]({ ...props, placement: 'latest' }), /Last turn/)
  assert.match(app[native]({ ...props, placement: 'detail' }), /Half price/)
})
test('partial and unknown are not free', () => {
  const render = load([tail])[tail]
  const cost = fields => render({ ...props, useProjection: () => ({ turns: { 0: { ...data, ...fields } } }) })
  assert.match(cost({ totalCost: '0.00' }), /免费/)
  assert.match(cost({ totalCost: null }), /价格未收录/)
  assert.match(cost({ partial: true, knownCost: '0' }), /部分已知 ¥0/)
})
test('empty projections and empty groups stay hidden', () => {
  const app = load([native])
  for (const view of [undefined, {}, { turns: { 0: { groups: [] } }, latest: 0 }]) {
    assert.equal(app[native]({ placement: 'latest', useProjection: () => view }), null)
  }
})
test('only standalone cards repeat token totals; sub-cent precision survives', () => {
  const app = load([native, tail])
  assert.match(app[tail](props), /1 Tokens/)
  const precise = { ...data, totalCost: '0.000000001' }
  const detail = app[native]({ ...props, placement: 'detail', useProjection: () => ({ turns: { 0: precise }, summary: precise }) })
  assert.doesNotMatch(detail, /1 Tokens/)
  assert.match(detail, /¥0[.]000000001/)
  assert.match(detail, /¥0[.]00000100</)
})
test('message action wins only for a unique mapping', () => {
  const action = 'conversation.chat.assistant-actions'
  const app = load([tail, action])
  const item = { ...data, messageId: 'm' }
  const request = { ...props, messageId: 'm', useProjection: () => ({ turns: { 0: item } }) }
  assert.match(app[action](request), /<button>.*本轮消耗额度/)
  assert.equal(app[tail](request), null)
  assert.equal(app[action](props), null)
  assert.match(app[tail](props), /<button>/)
  request.useProjection = () => ({ turns: { 0: item, 1: item } })
  assert.equal(app[action](request), null)
  assert.match(app[tail](request), /<button>/)
})
test('mixed pricing preserves currencies and explains subscription', () => {
  const mixed = { ...data, currencyTotals: [data, { currency: 'USD', totalCost: '2' }],
    groups: [...data.groups, { ...data.groups[0], currency: 'USD', model: 'GPT', cacheSavings: '1', callCount: 3 }] }
  const html = load([tail])[tail]({ ...props, useProjection: () => ({ turns: { 0: mixed } }) })
  assert.match(html, /¥0.00000100 .*\$2.*<details>.*GPT.*3 次调用.*缓存节省.*\$1.*不代表订阅扣费/)
})
test('native latest footer is a full-width aligned control with theme-safe styling', () => {
  const nodes = []
  const app = load([native], 'zh', { nodes })
  const partial = { ...data, currency: 'USD', partial: true, knownCost: '6.7342776', totalCost: null,
    groups: [{ ...data.groups[0], currency: 'USD', totalCost: null }] }
  const html = app[native]({ ...props, placement: 'latest', useProjection: () => ({ latest: 0, turns: { 0: partial }, summary: partial }) })
  const button = nodes.find(n => n.tag === 'button' && n.props['data-turn-cost'] === 'latest')
  assert.ok(button)
  assert.equal(button.props['aria-label'], '会话累计 部分已知 $6.73427760')
  assert.equal(button.props.type, 'button')
  assert.equal(button.props['aria-haspopup'], 'dialog')
  assert.equal(typeof button.props.onClick, 'function')
  const style = button.props.style
  assert.equal(style.width, '100%')
  assert.equal(style.boxSizing, 'border-box')
  assert.equal(style.borderTop, '1px solid color-mix(in srgb, currentColor 12%, transparent)')
  assert.equal(style.marginTop, 10)
  assert.equal(style.paddingTop, 8)
  assert.equal(style.paddingLeft, 0)
  assert.equal(style.paddingRight, 0)
  assert.equal(style.justifyContent, 'space-between')
  assert.equal(style.flexWrap, 'wrap')
  const inner = html.match(/<button>(.*?)<\/button>/)?.[1]
  assert.ok(inner)
  assert.doesNotMatch(inner, /<svg/)
  assert.match(inner, /^<span><span>会话累计<\/span><span>部分已知<\/span><\/span><span>\$6[.]73427760<\/span>$/)
  const note = nodes.find(n => n.tag === 'span' && n.children[0] === '部分已知')
  assert.ok(note)
  assert.equal(note.props.style.fontSize, 11)
  assert.equal(note.props.style.fontWeight, 400)
  assert.equal(note.props.style.opacity, 0.72)
  assert.match(note.props.style.color, /var\(--dsw-alias-label-tertiary/)
  const value = nodes.find(n => n.tag === 'span' && n.children[0] === '$6.73427760')
  assert.ok(value)
  assert.equal(value.props.style.textAlign, 'right')
  assert.equal(value.props.style.fontVariantNumeric, 'tabular-nums')
  assert.equal(value.props.style.marginLeft, 'auto')
  assert.equal(value.props.style.minWidth, 0)
  assert.equal(value.props.style.overflowWrap, 'anywhere')
  const dialog = nodes.find(n => n.tag === 'div' && n.props.role === 'dialog')
  assert.ok(dialog)
  assert.equal(dialog.props['aria-label'], '会话累计 部分已知 $6.73427760')
})
test('composer.dock fallback keeps the compact icon reading', () => {
  const nodes = []
  const app = load([dock], 'zh', { nodes })
  const partial = { ...data, currency: 'USD', partial: true, knownCost: '6.7342776', totalCost: null,
    groups: [{ ...data.groups[0], currency: 'USD', totalCost: null }] }
  const html = app[dock]({ ...props, useProjection: () => ({ latest: 0, turns: { 0: partial }, summary: partial }) })
  const button = nodes.find(n => n.tag === 'button' && n.props['data-turn-cost'] === 'latest')
  assert.ok(button)
  assert.equal(button.props.style.display, 'inline-flex')
  assert.equal(button.props.style.padding, 4)
  assert.equal(button.props.style.borderTop, undefined)
  assert.equal(button.props.style.width, undefined)
  assert.match(html, /<button><svg/)
  assert.match(html, /会话累计 部分已知 \$6[.]73427760/)
})
test('native latest footer keeps multi-currency precision and wraps without overflow', () => {
  const nodes = []
  const app = load([native], 'en', { nodes })
  const mixed = { ...data, partial: true, knownCost: '6.7342776', totalCost: null,
    currencyTotals: [
      { currency: 'USD', knownCost: '6.7342776', totalCost: '6.7342776' },
      { currency: 'CNY', knownCost: '48.123456789', totalCost: '48.123456789' },
    ],
    groups: [
      { ...data.groups[0], currency: 'USD', totalCost: null },
      { ...data.groups[0], currency: 'CNY', totalCost: null },
    ] }
  const html = app[native]({ ...props, placement: 'latest', useProjection: () => ({ latest: 0, turns: { 0: mixed }, summary: mixed }) })
  const button = nodes.find(n => n.tag === 'button' && n.props['data-turn-cost'] === 'latest')
  assert.ok(button)
  assert.equal(button.props['aria-label'], 'Session total Partial $6.73427760 / ¥48.123456789')
  const style = button.props.style
  assert.equal(style.flexWrap, 'wrap')
  assert.equal(style.minWidth, 0)
  assert.equal(style.maxWidth, '100%')
  assert.equal(style.columnGap, 12)
  const value = nodes.find(n => n.tag === 'span' && n.children[0] === '$6.73427760 / ¥48.123456789')
  assert.ok(value)
  assert.equal(value.props.style.textAlign, 'right')
  assert.equal(value.props.style.minWidth, 0)
  assert.equal(value.props.style.maxWidth, '100%')
  assert.equal(value.props.style.overflowWrap, 'anywhere')
  assert.match(html, /Session total.*Partial.*\$6[.]73427760 \/ ¥48[.]123456789/)
})
test('session total reads view.summary across two turns instead of the latest turn', () => {
  const makeTurn = (messageId, tokens, cost) => ({ ...data, messageId, totalTokens: tokens, totalCost: cost,
    knownCost: cost, currency: 'CNY', partial: false,
    currencyTotals: [{ currency: 'CNY', knownCost: cost, totalCost: cost }],
    groups: [{ ...data.groups[0], model: 'demo', callCount: 1,
      rows: [{ kind: 'miss', tokens, unitPrice: '1', amount: cost }], totalCost: cost }] })
  const first = makeTurn('m1', 100, '1'), second = makeTurn('m2', 200, '2')
  const summary = { totalTokens: 300, totalCost: '3', knownCost: '3', currency: 'CNY', partial: false,
    currencyTotals: [{ currency: 'CNY', knownCost: '3', totalCost: '3' }],
    groups: [{ ...data.groups[0], model: 'demo', callCount: 2,
      rows: [{ kind: 'miss', tokens: 300, unitPrice: '1', amount: '3' }], totalCost: '3' }] }
  const view = { latest: 1, turns: { 0: first, 1: second }, summary }
  const action = 'conversation.chat.assistant-actions'
  const app = load([native, tail, action], 'zh')
  const dockApp = load([dock], 'zh')
  const footer = app[native]({ turn: { turn: 1 }, placement: 'latest', useProjection: () => view })
  assert.match(footer, /会话累计/)
  assert.doesNotMatch(footer, /最近一轮|本轮/)
  assert.match(footer, /¥3[.]00000000/)
  assert.doesNotMatch(footer, /¥2[.]00000000/)
  assert.match(footer, /<strong[^>]*>会话累计<\/strong>.*2 次调用.*¥3[.]00000000/s)
  const dockHtml = dockApp[dock]({ useProjection: () => view })
  assert.match(dockHtml, /会话累计/)
  assert.doesNotMatch(dockHtml, /最近一轮|本轮/)
  assert.match(dockHtml, /¥3[.]00000000/)
  assert.doesNotMatch(dockHtml, /¥2[.]00000000/)
  const enFooter = load([native], 'en')[native]({ placement: 'latest', useProjection: () => view })
  assert.match(enFooter, /Session total/)
  assert.doesNotMatch(enFooter, /Last turn|This turn/)
  assert.match(enFooter, /¥3[.]00000000/)
  const detail = app[native]({ turn: 1, placement: 'detail', useProjection: () => view })
  assert.doesNotMatch(detail, /会话累计|¥3[.]00000000/)
  assert.match(detail, /¥2[.]00000000/)
  const enDetail = load([native], 'en')[native]({ turn: 0, placement: 'detail', useProjection: () => view })
  assert.doesNotMatch(enDetail, /Session total/)
  assert.match(enDetail, /¥1[.]00000000/)
  const actionHtml = app[action]({ messageId: 'm1', useProjection: () => view })
  assert.match(actionHtml, /本轮消耗额度.*¥1[.]00000000/s)
  assert.doesNotMatch(actionHtml, /会话累计|¥3[.]00000000/)
  assert.equal(app[native]({ placement: 'latest', useProjection: () => ({ latest: 1, turns: { 0: first, 1: second } }) }), null)
  assert.equal(dockApp[dock]({ useProjection: () => ({ latest: 1, turns: { 0: first, 1: second } }) }), null)
})
test('session summary keeps currencies independent and marks unknown parts', () => {
  const usd = { ...data.groups[0], currency: 'USD', model: 'GPT', totalCost: '1.5',
    rows: [{ kind: 'miss', tokens: 1, unitPrice: '1', amount: '1.5' }] }
  const unknown = { ...data.groups[0], currency: 'CNY', model: 'mystery', totalCost: null,
    rows: [{ kind: 'miss', tokens: 2, unitPrice: null, amount: null }] }
  const summary = { totalTokens: 3, totalCost: null, knownCost: null, currency: null, partial: true,
    currencyTotals: [{ currency: 'USD', knownCost: '1.5', totalCost: '1.5' }], groups: [usd, unknown] }
  const view = { latest: 1, turns: { 0: data, 1: data }, summary }
  const html = load([native], 'zh')[native]({ placement: 'latest', useProjection: () => view })
  assert.match(html, /会话累计.*部分已知.*\$1[.]50000000/)
  assert.match(html, /价格未收录/)
  assert.doesNotMatch(html, /最近一轮|本轮/)
})

function stockFixture() {
  const stock = { options: { id: 'usage', order: 1 }, module: '@deepseek-ai/dsh-client-ui-chat', inject: () => ({}) }
  const entries = [stock]
  const host = { nodes: [], registry: {
    entries: () => entries,
    subscribe(name, fn) {
      assert.equal(name, dock)
      host.sync = fn
      return () => { delete host.sync }
    },
  } }
  const app = load([dock], 'en', host)
  const render = (usage, summary = data, mode = 'full') => app[dock]({
    useProjection: k => ({ turnCost: { summary }, tokenUsage: usage })[k],
    usePerformanceUsage: pick => pick(mode),
  })
  return { app, entries, host, render, stock }
}

const usage = { uncachedInputTokens: 100, cacheReadTokens: 700, cacheWriteTokens: 200, outputTokens: 543 }
test('stock replacement keeps token buckets separate from ended session estimates', () => {
  const { host, render, stock } = stockFixture()
  assert.equal(host.registration.id, 'usage')
  assert.equal(host.registration.order, 1)
  assert.equal(host.registration.priority, -1)
  assert.equal(host.registration.inject, stock.inject)
  const html = render(usage)
  assert.match(html, /1.5K tok · Cache hit 70%/)
  assert.match(html, /1,543 tok.*100 tok.*700 tok.*200 tok.*543 tok.*Session total.*¥0.00000100/s)
  assert.equal(host.nodes.filter(n => n.tag === 'button').length, 1)
  assert.ok(host.nodes.some(n => n.tag === 'details' && n.props['data-turn-cost'] === 'latest'))
  assert.doesNotMatch(render(usage, data, 'compact'), /1.5K tok/)
  assert.doesNotMatch(render(usage, null), /Session total/)
  assert.match(render(null), /Session total/)
  assert.equal(render(null, null), null)
})
test('cache hit never rounds a miss to a full hit and handles output-only usage', () => {
  const { render } = stockFixture()
  const view = { ...usage, uncachedInputTokens: 1, cacheReadTokens: 9999, cacheWriteTokens: 0 }
  assert.match(render(view), /99.99%/)
  assert.match(render({ ...view, uncachedInputTokens: 0 }), /100%/)
  assert.doesNotMatch(render({ ...view, uncachedInputTokens: 0, cacheReadTokens: 0 }, null), /Cache hit|Cache write/)
  assert.match(render({ ...view, cacheReadTokens: Number.MAX_SAFE_INTEGER - 1000 }), /99.999/)
})
test('competing entry, reload, enhanced host and unload leave no orphan control', async () => {
  const { host, entries, stock } = stockFixture()
  entries.push({ ...stock, module: 'other' })
  host.sync()
  assert.equal(host.registration.id, 'dsh-plugin-turn-cost')
  entries.pop()
  host.sync()
  assert.equal(host.registration.id, 'usage')
  host.add(native)
  assert.equal(host.sync, undefined)
  host.drop(native)
  await Promise.resolve()
  assert.equal(host.registration.id, 'usage')
  host.stop()
  assert.equal(host.sync, undefined)
})

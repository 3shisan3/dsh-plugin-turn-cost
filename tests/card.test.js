import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const tail = 'conversation.chat.turnTail', native = 'conversation.chat.turnCost', dock = 'conversation.composer.dock'
function load(names, lang = 'zh') {
  let module, dict
  const slots = {}
  runInNewContext(code, { window: { __ModuleLoader__: { load: m => { module = m } } } })
  assert.equal(module.id, 'dsh-plugin-turn-cost')
  const createElement = (tag, props, ...children) => typeof tag === 'function' ? tag(props) : `<${tag}>${children.flat().join('')}</${tag}>`
  module.factory(id => { assert.equal(id, 'react'); return { createElement } }).apply({
    effect: fn => fn(), locale: { register: (_, texts) => { dict = texts[lang] } },
    slots: { spec: n => names.includes(n), inject(n, fn) { assert.ok(names.includes(n)); fn() },
      register({ name }, render) { slots[name] = props => render({ t: k => dict[k], ...props }) } },
  })
  return slots
}
const data = { totalTokens: 1, totalCost: '0.000001', currency: 'CNY', contextTokens: 2, contextWindow: 8,
  groups: [{ period: 'offPeak', source: 'reference', model: 'demo', currency: 'CNY', multiplier: '0.5', cacheUnavailable: true,
    rows: [{ kind: 'miss', tokens: 1, unitPrice: '1', amount: '0.000001' }], totalCost: '0.000001' }] }
const props = { turn: { turn: 0 }, useProjection(key) { assert.equal(key, 'turnCost'); return { latest: 0, turns: { 0: data } } } }
test('legacy and missing slots', () => {
  assert.deepEqual(load([]), {})
  const app = load([tail, dock])
  assert.match(app[dock](props), /最近一轮/)
  assert.match(app[tail](props), /demo.*低谷.*半价.*单价.*0.000001.*缺少缓存拆分.*上下文估算.*25[.]0%/)
  assert.equal(app[tail]({ ...props, turn: { turn: 2 } }), null)
})
test('native controls remain unique', () => {
  const app = load([native, tail, dock], 'en')
  assert.equal(app[dock], undefined)
  assert.equal(app[tail]({ ...props, nativeUsage: true }), null)
  assert.equal(app[native]({ ...props, turn: 0, placement: 'summary' }), '<span>Estimated cost ¥0.00000100</span>')
  assert.match(app[native]({ ...props, placement: 'latest' }), /Last turn/)
  assert.match(app[native]({ ...props, placement: 'detail' }), /Half price/)
})
test('partial and unknown are not free', () => {
  const render = load([tail])[tail]
  const cost = fields => render({ ...props, useProjection: () => ({ turns: { 0: { ...data, ...fields } } }) })
  assert.match(cost({ totalCost: '0.00' }), /免费/)
  assert.match(cost({ totalCost: null }), /本轮估算 未知/)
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
  const detail = app[native]({ ...props, placement: 'detail', useProjection: () => ({ turns: { 0: { ...data, totalCost: '0.000000001' } } }) })
  assert.doesNotMatch(detail, /1 Tokens/)
  assert.match(detail, /¥0[.]000000001/)
  assert.match(detail, /<td>0[.]00000100</)
})

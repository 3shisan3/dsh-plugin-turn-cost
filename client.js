// Read only the public turnCost projection; preserve Host decimal strings.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-turn-cost',
  factory(require) {
    const { createElement: h } = require('react')
    const en = {
      estimate: 'Estimated cost', latest: 'Last turn', total: 'Total', partial: 'Partial', unknown: 'Unknown',
      hit: 'Cache hit', miss: 'Cache miss', output: 'Output', write: 'Cache write', input: 'Input',
      peak: 'Peak', offPeak: 'Off-peak', flat: 'Flat rate', half: 'Half price', free: 'Free',
      rate: 'Per million', amount: 'Cost', kind: 'Type', context: 'Estimated context', tokens: 'Tokens',
      split: 'Cache breakdown unavailable. Input estimated at the miss rate.',
      reference: 'Reference', custom: 'Custom', provider: 'Provider', note: 'Estimate only. Your provider determines actual charges.',
    }
    const zh = {
      estimate: '本轮估算', latest: '最近一轮', total: '合计', partial: '部分已知', unknown: '未知',
      hit: '缓存命中', miss: '未命中', output: '输出', write: '缓存写入', input: '输入',
      peak: '高峰', offPeak: '低谷', flat: '固定价', half: '半价', free: '免费',
      rate: '单价/百万', amount: '金额', kind: '类型', context: '上下文估算', tokens: 'Tokens',
      split: '缺少缓存拆分，输入按未命中价估算。',
      reference: '参考价', custom: '自定义', provider: '供应商价', note: '仅供估算，实际扣费以供应商账单为准。',
    }
    const base = { fontSize: 12, lineHeight: 1.65, fontVariantNumeric: 'tabular-nums',
      minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', color: 'inherit' }
    const tint = 'color-mix(in srgb, currentColor 6%, transparent)'
    function amount(value) {
      if (value == null) return '—'
      const [whole, fraction = ''] = value.split('.')
      return whole + '.' + fraction.padEnd(8, '0')
    }
    const money = (value, currency, t) => value == null || !currency ? t('unknown') : (currency === 'USD' ? '$' : '¥') + amount(value)

    function group(g, key, t) {
      const discount = Number(g.multiplier) === 0.5 ? t('half') : Number(g.multiplier) === 1 ? '' : '×' + g.multiplier
      const cell = (tag, value, i) => h(tag, { key: i, style: { textAlign: i ? 'end' : 'start', padding: 2 } }, value)
      return h('section', { key, style: { background: tint, borderRadius: 8, padding: 8 } },
        h('strong', null, [g.provider, g.model].filter(Boolean).join(' / ') || t('unknown')),
        h('div', null, [t(g.period), discount, t(g.source), g.version, g.currency].filter(Boolean).join(' · ')),
        h('table', { style: { width: '100%', tableLayout: 'fixed', font: 'inherit', color: 'inherit' } },
          h('thead', null, h('tr', null, ['kind', 'tokens', 'rate', 'amount'].map((k, i) => cell('th', t(k), i)))),
          h('tbody', null, g.rows.map(r => h('tr', { key: r.kind },
            [t(g.cacheUnavailable && r.kind === 'miss' ? 'input' : r.kind), r.tokens, r.unitPrice ?? '—', amount(r.amount)]
              .map((v, i) => cell('td', v, i)))))),
        h('strong', null, t('total'), ' ', money(g.totalCost, g.currency, t)),
        g.cacheUnavailable && h('div', null, t('split')))
    }

    function card({ useProjection, turn, placement, nativeUsage, t }) {
      const view = useProjection('turnCost')
      const latest = placement === 'latest'
      const data = view?.turns?.[latest ? view.latest : turn?.turn ?? turn]
      if (!data?.groups?.length || nativeUsage) return null
      const cost = money(data.partial ? data.knownCost : data.totalCost, data.currency, t)
      const free = !data.partial && data.totalTokens > 0 && /^0([.]0+)?$/.test(data.totalCost)
      const label = [t(latest ? 'latest' : 'estimate'), data.partial && t('partial'), free && t('free'), cost].filter(Boolean).join(' ')
      if (placement === 'summary') return h('span', { style: base }, label)
      const { contextTokens: used, contextWindow: max } = data
      const body = h('div', { style: { ...base, display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 6,
        maxHeight: '45vh', overflow: 'auto', textAlign: 'start', paddingBlock: 6 } },
        h('strong', null, label, placement === 'detail' ? '' : ` · ${data.totalTokens} ${t('tokens')}`),
        data.groups.map((g, i) => group(g, i, t)),
        used != null && max > 0 && h('div', null, t('context'), ' ', used, ' / ', max, ' · ', (100 * used / max).toFixed(1), '%',
          h('progress', { value: used, max, 'aria-label': t('context'), style: { width: '100%', height: 6 } })),
        h('div', null, t('note')))
      return placement === 'detail' ? body : h('details', { style: base },
        h('summary', { style: { cursor: 'pointer', padding: '2px 6px' } }, label), body)
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('turnCost', { en, zh }), 'turn cost locale')
        const mount = (name, component) => ctx.slots.register({ name, locale: 'turnCost', id: 'dsh-plugin-turn-cost' }, component)
        const tail = 'conversation.chat.turnTail'
        const dock = 'conversation.composer.dock'
        const native = 'conversation.chat.turnCost'
        const add = (name, component) => {
          if (ctx.slots.spec(name)) ctx.slots.inject(name, () => mount(name, component))
        }
        add(tail, card)
        if (ctx.slots.spec(native)) add(native, card)
        else add(dock, props => h(card, { ...props, placement: 'latest' }))
      },
    }
  },
})

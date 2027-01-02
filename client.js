// Read only the public turnCost projection; preserve Host decimal strings.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-turn-cost',
  factory(require) {
    const { createElement: h, useRef, useState, useLayoutEffect, Fragment } = require('react')
    const en = {
      tokenUsage: 'Token usage', read: 'Cache read',
      incomplete: 'Reported 0 credits (incomplete)', reported: 'Officially reported', credits: 'credits', missing: 'Credits unknown', scope: 'This turn', child: 'Child session', equivalent: 'API equivalent',
      unpublished: 'Unpublished', title: 'Turn cost', badge: 'Estimate', calls: 'calls', saved: 'Cache savings', usage: 'Usage',
      idle: 'Schedule flexible tasks off-peak.', api: 'API reference only, not a subscription charge.',
      estimate: 'Estimated cost', latest: 'Last turn', session: 'Session total', total: 'Total', partial: 'Partial', unknown: 'Price unavailable',
      hit: 'Cache hit', miss: 'Cache miss', output: 'Output', write: 'Cache write', input: 'Input',
      peak: 'Peak', offPeak: 'Off-peak', flat: 'Flat rate', half: 'Half price', free: 'Free',
      rate: 'Per million', amount: 'Cost', kind: 'Type', context: 'Estimated context', tokens: 'Tokens',
      split: 'Cache breakdown unavailable. Input estimated at the miss rate.',
      reference: 'Reference', custom: 'Custom', provider: 'Provider', note: 'Estimate only. Your provider determines actual charges.',
    }
    const zh = {
      tokenUsage: 'Token 用量', read: '缓存读取',
      incomplete: '已上报0积分(不完整)', reported: '官方上报', credits: '积分', missing: '积分未知', scope: '本轮', child: '子会话', equivalent: 'API 等值',
      unpublished: '未公布', title: '本轮消耗额度', badge: '估算', calls: '次调用', saved: '缓存节省', usage: '用量',
      idle: '非紧急任务可安排在空闲时段。', api: 'API 参考价，不代表订阅扣费。',
      estimate: '本轮估算', latest: '最近一轮', session: '会话累计', total: '合计', partial: '部分已知', unknown: '价格未收录',
      hit: '缓存命中', miss: '未命中', output: '输出', write: '缓存写入', input: '输入',
      peak: '高峰', offPeak: '空闲', flat: '固定价', half: '半价', free: '免费',
      rate: '单价 / 百万 tokens', amount: '金额', kind: '类型', context: '上下文估算', tokens: 'Tokens',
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

    const line = '1px solid color-mix(in srgb, currentColor 12%, transparent)'
    const flex = { display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'space-between' }
    const muted = { opacity: 0.72 }
    function row(label, value) {
      return h('div', { style: flex }, h('span', { style: muted }, label), h('span', null, value))
    }
    function group(g, key, t, multi) {
      const cost = value => money(value, g.currency, t)
      const discount = Number(g.multiplier) === 0.5 ? t('half') : g.multiplier != null && Number(g.multiplier) !== 1 ? '×' + g.multiplier : ''
      const model = [g.model, g.callCount && `${g.callCount} ${t('calls')}`, multi && cost(g.totalCost)].filter(Boolean).join(' · ')
      return h(multi ? 'details' : 'section', { key, style: { borderTop: line, paddingTop: 8 } },
        h(multi ? 'summary' : 'strong', { style: { cursor: multi ? 'pointer' : undefined, fontSize: 13 } }, model || t('unknown')),
        h('div', { style: muted }, [g.provider, g.currency, g.source && t(g.source), g.version].filter(Boolean).join(' · ')),
        g.totalCost == null ? h('strong', null, t('unknown')) : h('div', null,
          [g.period && t(g.period), discount, g.period === 'peak' && t('idle')].filter(Boolean).join(' · ')),
        g.rows.map(r => h('section', { key: r.kind, style: { marginTop: 8, borderLeft: '2px solid #7195ea', paddingLeft: 10 } },
          h('b', null, t(g.cacheUnavailable && r.kind === 'miss' ? 'input' : r.kind)),
          r.unitPrice == null ? row(t('rate'), t(g.version ? 'unpublished' : 'unknown')) : row(t('rate'), (g.currency === 'USD' ? '$' : '¥') + r.unitPrice),
          row(t('usage'), r.tokens), r.amount != null && row(t('amount'), cost(r.amount)))),
        g.cacheSavings != null && row(t('saved'), cost(g.cacheSavings)),
        g.cacheUnavailable && h('div', null, t('split')))
    }

    function Popover({ label, latest, footer, body, usage }) {
      const anchor = useRef(null), panel = useRef(null)
      const [open, setOpen] = useState(false)
      useLayoutEffect(() => {
        if (!open) return
        const button = anchor.current, box = panel.current
        // Browser top layer escapes virtual-list transforms without react-dom.
        if (box.showPopover) {
          box.setAttribute('popover', 'manual')
          box.showPopover()
        }
        function place() {
          const rect = button.getBoundingClientRect()
          const above = rect.top - 16, below = window.innerHeight - rect.bottom - 16
          const up = above >= box.scrollHeight + 2 || above >= below
          box.style.maxHeight = Math.max(0, up ? above : below) + 'px'
          box.style.top = (up ? rect.top - box.offsetHeight - 8 : rect.bottom + 8) + 'px'
          box.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - box.offsetWidth - 8)) + 'px'
        }
        function dismiss(e) {
          if (e.type === 'keydown') {
            if (e.key !== 'Escape') return
            button.focus({ preventScroll: true })
          } else if (box.contains(e.target) || button.contains(e.target)) return
          setOpen(false)
        }
        place()
        const observer = new ResizeObserver(place)
        observer.observe(box)
        const listeners = { click: dismiss, scroll: place, resize: place, pointerdown: dismiss, keydown: dismiss, toggle: place }
        for (const [type, fn] of Object.entries(listeners)) window.addEventListener(type, fn, true)
        return () => {
          observer.disconnect()
          for (const [type, fn] of Object.entries(listeners)) window.removeEventListener(type, fn, true)
          box.hidePopover?.()
        }
      }, [open])
      const style = usage
        ? { ...base, display: 'inline-flex', alignItems: 'center', gap: 6, lineHeight: '20px',
            padding: '1px 8px', border: 0, borderRadius: 6, cursor: 'pointer',
            color: 'var(--dsw-alias-label-tertiary)', background: open ? tint : 'transparent' }
        : footer
        ? { ...base, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap',
            columnGap: 12, rowGap: 2, width: '100%', boxSizing: 'border-box', marginTop: 10,
            paddingTop: 8, paddingLeft: 0, paddingRight: 0, paddingBottom: 0, border: 0, borderTop: line,
            borderRadius: 0, cursor: 'pointer', textAlign: 'start', background: open ? tint : 'transparent' }
        : { ...base, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', border: 0,
            padding: 4, borderRadius: 6, background: open ? tint : 'transparent' }
      const content = footer
        ? [
            h('span', { style: { display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0 6px',
              minWidth: 0, maxWidth: '100%', flex: '0 1 auto' } },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, currentColor)', overflowWrap: 'anywhere' } }, footer.label),
              footer.note && h('span', { style: { fontSize: 11, lineHeight: '16px', fontWeight: 400, opacity: 0.72,
                color: 'var(--dsw-alias-label-tertiary, currentColor)' } }, footer.note)),
            footer.value && h('span', { style: { marginLeft: 'auto', minWidth: 0, maxWidth: '100%', textAlign: 'right',
              color: 'var(--dsw-alias-label-secondary, currentColor)', fontVariantNumeric: 'tabular-nums',
              overflowWrap: 'anywhere' } }, footer.value),
          ]
        : [h('svg', { key: 'icon', style: { flexShrink: 0 }, width: usage ? 14 : 16, height: usage ? 14 : 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
            h('ellipse', { cx: 12, cy: 5, rx: 8, ry: 3 }),
            h('path', { d: 'M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0' })), usage
            ? h('span', { key: 'label', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, label)
            : latest && label]
      return h(usage ? 'span' : Fragment, usage ? {
        'data-composer-stat': 'usage', style: { display: 'inline-flex', minWidth: 0 },
      } : null,
        h('button', { type: 'button', title: label, ref: anchor, 'aria-label': label, 'aria-expanded': open,
          'aria-haspopup': 'dialog', 'data-turn-cost': usage ? 'usage' : latest ? 'latest' : 'turn',
          onClick: e => { e.stopPropagation(); setOpen(!open) },
          style }, content),
        open && h('div', { role: 'dialog', 'aria-label': label, 'data-turn-cost-panel': '', ref: panel,
          onClick: e => e.stopPropagation(), style: { ...base, position: 'fixed', inset: 'auto', margin: 0, zIndex: 10000,
            width: 320, maxWidth: 'calc(100vw - 16px)', boxSizing: 'border-box', overflow: 'auto', overscrollBehavior: 'contain',
            borderRadius: 14, border: line, padding: 14, background: 'var(--dsw-alias-bg-module-platform, Canvas)',
            color: 'var(--dsw-alias-label-primary, CanvasText)', boxShadow: '0 6px 28px #0002' } }, body()))
    }


    const dock = 'conversation.composer.dock'
    function compactCount(n) {
      const unit = n >= 1e6 ? 1e6 : n >= 1e3 ? 1e3 : 1
      const scaled = n / unit
      const value = scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10
      return value + (unit === 1e6 ? 'M' : unit === 1e3 ? 'K' : '')
    }

    function usageStats(data) {
      if (!data) return
      const { uncachedInputTokens: input, cacheReadTokens: read, cacheWriteTokens: write, outputTokens: output } = data
      const prompt = input + read + write, total = prompt + output
      if (!total || ![input, read, write, output, total].every(n => Number.isSafeInteger(n) && n >= 0)) return
      let hit = null
      if (prompt) {
        // Retain enough precision to distinguish a partial hit from a full one.
        let scale = 1n
        const denominator = BigInt(prompt)
        for (;;) {
          const units = (200n * BigInt(read) * scale + denominator) / (2n * denominator)
          if (read === prompt || units < 100n * scale) {
            const digits = String(units).padStart(String(scale).length, '0')
            const at = digits.length - String(scale).length + 1
            hit = (scale === 1n ? digits : digits.slice(0, at) + '.' + digits.slice(at)) + '%'
            break
          }
          scale *= 10n
        }
      }
      return { input, read, write, output, total, hit }
    }

    function Usage({ useProjection, usePerformanceUsage, t, sessionId }) {
      const usage = usageStats(useProjection('tokenUsage'))
      const summary = useProjection('turnCost')?.summary
      const compact = usePerformanceUsage?.(mode => mode) === 'compact'
      if (!usage) return display(summary, 'latest', t)
      const { input, read, write, output, total, hit } = usage
      const label = [(!compact || !hit) && compactCount(total) + ' tok', hit && t('hit') + ' ' + hit].filter(Boolean).join(' · ')
      const exact = n => n.toLocaleString('en-US') + ' tok'
      const body = () => h('div', { style: { display: 'grid', gap: 6 }, 'data-session-stats-usage': '' },
        h('strong', { style: { ...flex, fontSize: 14, paddingBottom: 8, borderBottom: line } },
          t('tokenUsage'), h('span', null, exact(total))),
        hit && row(t('hit'), hit),
        row(t('input'), exact(input)), row(t('read'), exact(read)),
        write > 0 && row(t('write'), exact(write)), row(t('output'), exact(output)),
        display(summary, 'inline', t, true, true))
      return h(Popover, { key: sessionId, label, usage: true, body })
    }

    // Follow the lifetime of the stock usage control. Never displace a third-party replacement.
    function installUsage(slots, fallback) {
      if (!slots.entries || !slots.subscribe) return fallback()
      let previous, dispose
      function sync() {
        const entries = slots.entries(dock).filter(e => e.options.id === 'usage' && e.component !== Usage)
        const entry = entries.length === 1 ? entries[0] : null
        const stock = entry && entry.options.order === 1 && (entry.options.priority ?? 0) === 0 &&
          entry.module === '@deepseek-ai/dsh-client-ui-chat' && !entry.children && !entry.store ? entry : null
        if (stock === previous) return
        previous = stock
        dispose?.()
        dispose = stock ? slots.register({
          name: dock, id: 'usage', order: 1, priority: -1, locale: 'turnCost', inject: stock.inject,
        }, Usage) : fallback()
      }
      sync()
      const off = slots.subscribe(dock, sync)
      return () => { off(); dispose?.() }
    }

    const indexes = new WeakMap()
    function byMessage(turns, id) {
      if (!turns || id == null) return
      if (!indexes.has(turns)) {
        const index = new Map()
        for (const item of Object.values(turns)) {
          if (item.messageId != null) index.set(item.messageId, index.has(item.messageId) ? null : item)
        }
        indexes.set(turns, index)
      }
      return indexes.get(turns).get(id)
    }

    function creditLabel(billing, t, child, session) {
      if (!['codebuddy', 'codebuddy_intl'].includes(billing?.provider)) return ''
      const { credits, creditStatus, settled } = billing
      const valid = typeof credits === 'string' && /^(0|[1-9][0-9]*)([.][0-9]+)?$/.test(credits)
      const known = creditStatus === 'known' && settled === true
      const zero = valid && !/[1-9]/.test(credits)
      const prefix = [t(child ? 'child' : session ? 'session' : 'scope'), t('reported')]
      if (zero && creditStatus === 'partial') return [prefix[0], t('incomplete')].join(' ')
      if (valid && known && zero) prefix.reverse()
      if (!valid || (!known && (zero || creditStatus !== 'partial' && creditStatus !== 'known'))) return [...prefix, t('missing')].join(' ')
      return [...prefix, !known && t('partial'), zero ? '0' : credits, t('credits')].filter(Boolean).join(' ')
    }

    function metric({ childId, external, childProjectionValues, parentProjectionValues, t }) {
      const data = external ? parentProjectionValues?.turnCost?.children?.[childId] : childProjectionValues?.turnCost?.summary
      return display(data, 'child', t)
    }

    function card({ useProjection, turn, placement, messageId, actions, t, footer, session }) {
      const view = useProjection('turnCost')
      const latest = placement === 'latest'
      const total = session || latest
      const data = placement === 'action' ? byMessage(view?.turns, messageId)
        : total ? view?.summary
        : view?.turns?.[turn?.turn ?? turn]
      if (data && actions && byMessage(view.turns, data.messageId) === data) return null
      return display(data, placement, t, footer, total)
    }

    function display(data, placement, t, footer, session = placement === 'latest') {
      const latest = placement === 'latest'
      const child = placement === 'child'
      const credits = creditLabel(data?.platformBilling, t, child, session)
      const groups = data?.groups ?? []
      if (!groups.length && !credits) return null
      const totals = data.currencyTotals?.length ? data.currencyTotals : [data]
      const cost = totals.map(c => money(data.partial ? c.knownCost : c.totalCost, c.currency, t)).join(' / ')
      const partial = data.partial && totals.some(c => c.knownCost != null) && (totals.length === 1 || groups.some(g => g.totalCost == null))
      const free = !credits && !child && !data.partial && data.totalTokens > 0 && /^0([.]0+)?$/.test(data.totalCost)
      const api = groups.length ? [t('equivalent'), partial && t('partial'), cost].filter(Boolean).join(' ') : ''
      const label = credits || child ? [credits || t('child'), api].filter(Boolean).join(' · ')
        : [t(session ? 'session' : 'estimate'), partial && t('partial'), free && t('free'), cost].filter(Boolean).join(' ')
      const footerContent = footer && latest ? {
        label: credits || t('session'),
        note: credits ? '' : [partial && t('partial'), free && t('free')].filter(Boolean).join(' '),
        value: credits ? api : cost,
      } : null
      if (child || placement === 'summary') return h('span', { style: base }, label)
      const { contextTokens: used, contextWindow: max } = data
      const percent = used != null && max > 0 ? (100 * used / max).toFixed(1) + '%' : null
      const detail = placement === 'detail' || placement === 'inline'
      const body = () => h('div', { style: { ...base, display: 'grid', gap: 8, textAlign: 'start',
        maxHeight: detail ? '45vh' : undefined, overflow: detail ? 'auto' : undefined } },
        credits && h('strong', null, credits),
        groups.length > 0 && h('div', { style: { ...flex, flexWrap: 'wrap' } },
          h('strong', { style: { fontSize: 14 } }, t(credits ? 'equivalent' : session ? 'session' : 'title')),
          h('span', { style: { background: tint, padding: '1px 5px', borderRadius: 6 } }, t('badge')),
          h('strong', { style: { marginLeft: 'auto', fontSize: 15 } }, partial && t('partial') + ' ', free && t('free') + ' ', cost)),
        groups.map((g, i) => group(g, i, t, groups.length > 1)),
        h('div', { style: { ...flex, borderTop: line, paddingTop: 8 } },
          !detail && data.totalTokens != null && `${data.totalTokens} ${t('tokens')}`,
          percent && h('span', { title: `${t('context')}: ${used} / ${max} ${t('tokens')}`, style: { ...flex, cursor: 'help' } },
            h('span', { style: { width: 16, height: 16, borderRadius: '50%', mask: 'radial-gradient(transparent 42%, black 45%)',
              background: `conic-gradient(#7195ea ${percent}, ${tint} 0)` } }), t('context'), ' ', percent)),
        groups.length > 0 && h('div', { style: muted }, t(credits || groups.some(g => g.currency === 'USD' || /gpt/i.test(g.model)) ? 'api' : 'note')))
      if (placement === 'inline') return h('details', {
        'data-turn-cost': 'latest', style: { marginTop: 4, borderTop: line, paddingTop: 8 },
      }, h('summary', { style: { cursor: 'pointer', overflowWrap: 'anywhere', fontWeight: 500 } }, label), body())
      return detail ? body() : h(Popover, { label, latest, footer: footerContent, body })
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('turnCost', { en, zh }), 'turn cost locale')
        const trailing = 'conversation.chat.trailing-actions'
        const old = 'conversation.chat.assistant-actions'
        const mount = (name, component) => ctx.slots.register({
          name, order: name === trailing || name === old ? 100 : 0, locale: 'turnCost', id: 'dsh-plugin-turn-cost',
        }, component)
        // inject follows declaration epochs. Defer fallback restoration until teardown finishes.
        function prefer(primary, first, legacy, second) {
          let active = false, available = false, remove
          function restore() {
            if (available && !active && !remove && ctx.slots.spec(legacy)) remove = legacy === dock
              ? installUsage(ctx.slots, () => mount(legacy, second))
              : mount(legacy, second)
          }
          function clear() {
            remove?.()
            remove = undefined
          }
          ctx.slots.inject(primary, () => {
            clear()
            const dispose = mount(primary, first)
            active = true
            return () => {
              active = false
              dispose()
              queueMicrotask(restore)
            }
          })
          ctx.slots.inject(legacy, () => {
            available = true
            restore()
            return () => { available = false; clear() }
          })
        }
        const action = props => h(card, { ...props, placement: 'action' })
        prefer(trailing, action, old, action)
        prefer('conversation.chat.turnCost',
          props => h(card, { ...props, footer: props.placement === 'latest',
            session: props.placement === 'latest' }),
          dock,
          props => h(card, { ...props, placement: 'latest' }))
        ctx.slots.inject('subagent.catalog.metric', () => mount('subagent.catalog.metric', metric))
        ctx.slots.inject('subagent.activity.metric', () => mount('subagent.activity.metric', metric))
        const tail = 'conversation.chat.turnTail'
        ctx.slots.inject(tail, () => mount(tail, props => h(card, {
          ...props, actions: !!(ctx.slots.spec(trailing) || ctx.slots.spec(old)),
        })))
      },
    }
  },
})

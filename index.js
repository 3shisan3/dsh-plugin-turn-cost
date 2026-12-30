import Schema from '@deepseek-ai/schemastery'
import { z } from 'zod'
import { createProjection } from './src/projection.js'
import { estimateTurn } from './src/usage-cost.js'

export const inject = ['sessionProjections']
export const Config = Schema.object({ pricingJson: Schema.string().default('{}') })

export async function apply(ctx, { pricingJson = '{}' } = {}) {
  const pricing = JSON.parse(pricingJson)
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  if (!object(pricing) || !Array.isArray(pricing.models ?? []) || !object(pricing.timePolicies ?? {})) {
    throw new TypeError('pricingJson must contain an optional models array and timePolicies object')
  }
  const projection = createProjection(estimateTurn, pricing)
  const turns = z.record(z.string(), z.unknown())
  projection.stateSchema = z.object({ turns, children: turns.optional(), latest: z.number().optional(), active: z.unknown().optional(),
    pending: z.unknown().optional(), sampled: z.boolean().optional(), window: z.number().nullable().optional() })
  projection.wire.viewSchema = z.object({ summary: z.unknown().optional(), turns, children: turns.optional(), latest: z.number().optional() })
  await ctx.sessionProjections.register(projection)
}

import test from "node:test"
import assert from "node:assert/strict"
import { createProjection } from "../src/projection.js"
import { estimateTurn } from "../src/usage-cost.js"
test("history uses each settled model and preserves unchanged context limits", () => {
  const p = createProjection(estimateTurn)
  const time = Date.parse("2026-12-30T10:00:00+08:00")
  const step = (turn, provider) => [
    { type: "step/start", time, data: {turn, step: 1} },
    { type: "assistant/message", time, data: {turn, step: 1, message: {source: {provider, model: "deepseek-flash"}},
      usage: {cacheReadTokens: 512, inputTokens: 4166, outputTokens: 310, totalTokens: 4988}} },
    { type: "turn/end", time, data: {turn} },
  ]
  const events = [{type:"request/context",data:{contextWindow:10000}}, ...step(1,"deepseek-official"), ...step(2,"deepseek-official"),
    {type:"request/context",data:{contextWindow:20000}}, ...step(3,"other")]
  const snapshot = events.reduce(p.apply, p.init())
  const {turns, latest} = p.wire.view(JSON.parse(JSON.stringify(snapshot)))
  assert.equal(latest, 3)
  assert.equal(turns[1].totalCost, "0.01083248")
  assert.equal(turns[2].contextTokens, 4988)
  assert.equal(turns[2].contextWindow, 10000)
  assert.equal(turns[3].totalCost, null)
  assert.equal(turns[3].contextWindow, 20000)
})

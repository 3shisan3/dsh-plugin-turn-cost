import test from "node:test"
import assert from "node:assert/strict"
import {estimateTurn} from "../src/usage-cost.js"
import {createProjection} from "../src/projection.js"
const model = "gpt-6.3-astra"
const usage = {cacheReadTokens:3072, inputTokens:1117,outputTokens:1430}
const request = {provider:"deck-codex",model,usage}
test("Astra uses standard API equivalent, including on Codex routes", () => {
  for (const provider of ["codex","deck-codex","openai","openai-official","openai-codex"]) {
    const turn = estimateTurn([{...request,provider}])
    assert.equal(turn.currency,"USD")
    assert.equal(turn.totalCost,"0.0673648")
    assert.deepEqual(turn.groups[0].rows.map(x=>x.unitPrice),["0.4","8","40"])
  }
})
test("each request counts cached input toward the threshold exactly once, not output", () => {
  const call = n => ({...request,usage:{inputTokens:1000,cacheReadTokens:n,outputTokens:500}})
  const result = estimateTurn([call(271000),call(271000),call(271001)])
  assert.deepEqual(result.groups.map(g=>g.callCount), [2,1])
  assert.deepEqual(result.groups.map(g=>g.rows.map(x=>x.unitPrice)),[["0.4","8","40"],["0.8","16","60"]])
})
test("custom rates win, unknown proxies never inherit API prices",()=>{
  const models = [{provider:request.provider,modelId:model,currency:"CNY",cacheHitInputPerMillion:"0",cacheMissInputPerMillion:"0",outputPerMillion:"0"}]
  assert.equal(estimateTurn([request],{models}).totalCost,"0")
  for (const extra of [{provider:"gateway"},{endpointId:"custom"},{model:"gpt-unlisted"}])
    assert.equal(estimateTurn([{...request,...extra}]).totalCost,null)
})
test("wire replay exposes the last assistant id and uses its settled provider",()=>{
  const def=createProjection(estimateTurn)
  const events=[1,2].flatMap(step=>[{type:"step/start",data:{turn:1,step}},
    {type:"assistant/message",data:{turn:1,step,message:{source:{provider:"codex",model},id:`msg-${step}`},usage}}])
  const st=[...events,{type:"turn/end",data:{turn:1}}].reduce(def.apply,def.init())
  const result=def.wire.view(JSON.parse(JSON.stringify(st))).turns[1]
  assert.equal(result.messageId,"msg-2")
  assert.equal(result.totalCost,"0.1347296")
})

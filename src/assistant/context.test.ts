import { describe, expect, it } from 'vitest'
import { analyse, DEFAULT_SETTINGS, offerResult } from '../model/analysis'
import { poolAnalysis } from '../model/pool'
import { applyOverrides, resolveVillage } from '../model/village'
import { DEMOS, EMPTY } from '../state/store'
import { makeT } from '../i18n'
import en from '../i18n/en'
import gu from '../i18n/gu'
import hi from '../i18n/hi'
import { inr } from '../lib/format'
import { buildContext } from './context'

const start = (id: keyof typeof DEMOS = 'medium') => {
  const demo = DEMOS[id]
  const village = resolveVillage(demo.villageId)!
  return {
    village, analysis: analyse(village, DEFAULT_SETTINGS), t: makeT(en),
    state: { ...EMPTY, villageId: village.id, pool: demo.pool },
    path: '/money', question: 'Will our village earn money from this project?',
  }
}

describe('Ask Vasudha grounded context', () => {
  it('answers an exact Hindi income lookup locally and leaves explanations to Gemini', () => {
    const req = start()
    const hiReq = { ...req, state: { ...req.state, lang: 'hi' as const }, t: makeT(hi) }
    const result = buildContext({ ...hiReq, question: 'हमारे गाँव की सालाना कमाई कितनी होगी?' })
    expect(result.localAnswer).toContain('₹7,045')
    expect(buildContext({ ...hiReq, question: 'हमारी कमाई इतनी कम क्यों है?' }).localAnswer).toBeUndefined()
    const search = buildContext({ ...hiReq, village: null, analysis: null, question: 'मंडला में गाँव खोजें' })
    expect(search.localAnswer).toContain('परिणाम')
    expect(search.facts[0].href).toMatch(/^\/select\?q=\d+/)
  })
  it('uses the same central net as the Money table and distinguishes net, gross, household and lifetime', () => {
    const req = start()
    const {facts, context} = buildContext(req)
    const mid = req.analysis.scenarios.mid
    expect(facts[0]).toEqual({label: 'Jamgaon · Central · Money to the village, each year', value: inr(mid.net), href:'/money'})
    expect(facts[0].value).toBe('₹7,045')
    expect(context.standalone).toMatchObject({scope:'Jamgaon', contractYears:10, scenarios:{mid:{
      annualNetINR: Math.round(mid.net), annualGrossINR: Math.round(mid.gross),
      annualNetPerHouseholdINR: Math.round(mid.netPerHousehold), lifetimeNetINR: Math.round(mid.netOverContract),
    }}})
    expect(context).not.toHaveProperty('checkedOffer')
  })

  it('uses only selected pool members and the pooled eligibility model', () => {
    const req = start('pool')
    const members = [req.village, ...req.state.pool.map(id => resolveVillage(id)!)]
    const p = poolAnalysis(members, req.state.settings)
    const {facts, context} = buildContext({...req, question: 'What changes if we pool?'})
    expect(context.selectedPool).toMatchObject({members: members.map(v=>v.name), results:{scenarios:{mid:{annualNetINR:Math.round(p.pooled.mid.net)}}}})
    expect(facts[0].value).toBe(inr(req.analysis.scenarios.mid.net))
    expect(facts[1].value).toBe(inr(p.pooled.mid.net))
    expect(facts[1].href).toBe('/pooling')
    expect(buildContext({...req, state:{...req.state,pool:[]},question:'What changes if we pool?'}).context.selectedPool).toBeNull()
  })

  it('reads edited settings on the next turn; temporary price simulations preserve stored settings', () => {
    const req = start()
    const settings = {...DEFAULT_SETTINGS, price:{...DEFAULT_SETTINGS.price, mid:750}}
    const active = {...req, state:{...req.state, settings},analysis:analyse(req.village,settings)}
    expect(buildContext(active).facts[0].value).toBe(inr(active.analysis.scenarios.mid.net))
    const sim = buildContext({...req, question:'What if the carbon price were ₹750?'})
    expect(sim.context.hypothetical).toMatchObject({saved:false, original:500, proposed:750})
    expect(sim.facts[1].value).toBe(inr(active.analysis.scenarios.mid.net))
    expect(req.state.settings.price.mid).toBe(500)
    for (const q of ['What if price were -10?', 'What if price were $750?', 'What if price were 750 USD?', 'What if price were 100001?', 'What if the price rises by 20%?', 'What if price were 600 and share were 40%?'])
      expect(buildContext({...req,question:q}).context.hypothetical).toMatch(/No simulation/)
  })

  it('supports local language simulations and visible facts', () => {
    const req = start()
    for (const [lang,dict,question] of [
      ['gu', gu, 'જો કાર્બનની કિંમત ₹૭૫૦ હોય તો?'], ['hi', hi, 'अगर कार्बन की कीमत ₹७५० हो तो?'],
    ] as const) {
      const result = buildContext({...req,t:makeT(dict), state:{...req.state, lang}, question})
      expect(result.context.hypothetical).toMatchObject({proposed:750})
      expect(result.facts[1].label).toContain(dict['money.headline'])
    }
  })

  it('labels illustrative, measured-dataset and user inputs separately and preserves the verification caveat', () => {
    const req = start()
    const village = applyOverrides(req.village, {households:600}, {socTCHa:{value:15, provenance:'dataset',source:'ISRIC live query (https://example.invalid?lat=1)', year:'2020'}})
    const live = {...req, village, analysis:analyse(village,DEFAULT_SETTINGS)}
    const {context} = buildContext({...live, question:'Which village figures were measured?'})
    expect(context.profileKind).toBe('illustrative')
    expect(context.fields).toEqual(expect.arrayContaining([
      expect.objectContaining({field:'population',provenance:'assumption'}),
      expect.objectContaining({field:'households',provenance:'input',value:600}),
      expect.objectContaining({field:'socTCHa',provenance:'dataset',source:'ISRIC live query'}),
    ]))
    expect(context.earningsGuaranteed).toBe(false)
    const m = buildContext({...live, question:'Is methodology approval verified?'}).context
    expect(m.methods).toEqual(expect.arrayContaining([expect.objectContaining({recordedStatus:'approved',statusVerified:false})]))
  })

  it('follows the checked offer on the brief and keeps example offers out of context', () => {
    const req = start()
    expect(buildContext({...req,path:'/offer',question:'What is this offer?'}).context.checkedOffer).toBeNull()
    const checked = {...req, state:{...req.state, offerCheckedAt:'2026-12-01'}, path:'/brief'}
    const result = buildContext(checked)
    expect(result.facts[0].value).toBe(inr(offerResult(req.analysis, req.state.offer).scenarios.mid.net))
    expect(result.context.checkedOffer).toHaveProperty('findings')
  })

  it('offers the picker without inventing village figures in general mode', () => {
    const r = buildContext({...start(), village:null, analysis:null})
    expect(r.facts).toEqual([])
    expect(r.context).toMatchObject({village:null, picker:'/select'})
  })

  it('maps localized starters and page-relative earnings questions to their screen results', () => {
    const req = start('pool')
    for (const [lang, dict] of [['en',en], ['hi',hi], ['gu',gu]] as const) {
      const local = {...req, state:{...req.state, lang, offerCheckedAt:'2026-12-01'}, t:makeT(dict)}
      const ask = (question: string, path: string) => buildContext({...local, question, path}).context
      expect(ask(dict['ask.source'], '/money')).toHaveProperty('fields')
      expect(ask(dict['ask.prompt'], '/pooling')).toHaveProperty('selectedPool.results')
      expect(ask(dict['ask.prompt'], '/offer')).toHaveProperty('checkedOffer.results')
      expect(ask(dict['ask.pool'], '/overview')).not.toHaveProperty('hypothetical')
    }
  })

  it('exposes the current readiness, confidence, break-even, assumptions and carbon model outputs', () => {
    const req = start()
    const check = (path:string, question:string) => buildContext({...req,path,question}).context
    expect(check('/readiness','How ready are we?')).toHaveProperty('readiness.eligibleScreenedPathways',req.analysis.eligibleCount)
    expect(check('/data','Explain this score')).toHaveProperty('confidence.overall',req.analysis.confidence.overall)
    expect(check('/money','What is break-even?')).toHaveProperty('centralBreakEven.annualCreditsNeeded',req.analysis.breakEven.creditsNeeded)
    expect(check('/assumptions','What is assumed?')).toHaveProperty('currentSettings.priceINRPerCredit',req.state.settings.price)
    expect(check('/carbon','What is the soil stock?')).toHaveProperty('soilStock.stockTCO2e',req.analysis.soilStock)
  })
})

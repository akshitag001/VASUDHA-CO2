import type { Analysis } from '../model/analysis'
import { analyse, changedSettings, METHODOLOGY_NOTE, offerResult } from '../model/analysis'
import { resolveVillage, type VillageProfile } from '../model/village'
import { poolAnalysis } from '../model/pool'
import { VILLAGE_FIELDS, type Scenario, type VillageField } from '../engine/types'
import type { ScenarioResult, ScenarioSet } from '../engine/finance'
import type { T, TKey } from '../i18n'
import { inr, num } from '../lib/format'
import { ASSUMPTIONS } from '../config/assumptions'
import type { Stored } from '../state/store'
import { searchVillages } from '../data/lgd'

export interface ChatFact {
  label: string
  value: string
  href: string
}

interface Request {
  village: VillageProfile | null
  analysis: Analysis | null
  state: Stored
  path: string
  question: string
  previousQuestion?: string
  t: T
}

export interface Grounding {
  localAnswer?: string
  context: Record<string, unknown>
  facts: ChatFact[]
}

type Topic = 'pool' | 'offer' | 'method' | 'carbon' | 'money' | 'brief' | 'confidence' | 'readiness' | 'assumptions' | 'breakEven'
const topics: [Topic, RegExp][] = [
  ['readiness', /readiness|checklist|how ready|तैयार|तैयारी|તૈયાર|તૈયારી/i],
  ['confidence', /confidence|विश्वसनीयता|भरोसा|વિશ્વાસ|વિશ્વસનીય/i],
  ['breakEven', /break[ -]?even|लागत वसूली|ब्रेक.?ईवन|બ્રેક.?ઈવન|ખર્ચ સરભર/i],
  ['assumptions', /assumptions?|धारण|मान्यता|मान्यताएँ|क्या मान[ाी]|क्या-क्या मान|kya maana|kya mana|manyata|dhaarna|dharna|ધારણાઓ/i],
  ['pool', /pool|together|neighbou?r|संयुक्त|पूल|मिलकर|मिल कर|साथ मिल|पड़ोस|पडोस|आसपास के गाँव|साझा परियोजना|pado[sz]|mil\s*kar|saath mil|साथ जुड़|સાથે|પાડોશ|સંયુક્ત|પૂલ/i],
  ['offer', /offer|deal|contract terms|प्रस्ताव|सौद|पेशकश|एग्रीमेंट|शर्त|sauda|shart|peshkash|prastav|ઓફર|દરખાસ્ત|સોદ/i],
  ['method', /methodolog|approv|eligible|eligibility|verified status|पद्धति|मंजूर|मंज़ूर|अनुमोद|पात्र|મંજૂર|પદ્ધતિ|પાત્ર/i],
  ['carbon', /measur|illustrative|soil|livestock|cropland|cattle|land area|population|(?:number of|how many) households|source of data|goats|sheep|buffalo|माप|मिट्टी|पशु|आबादी|जनसंख्या|कितने परिवार|अनुमानित गाँव|(?:आँकड़|आंकड़|डेटा).*(?:आए|आया|कहाँ|कहां|स्रोत)|mitti|pashu|aabadi|jansankhya|kitne pari?v[aw]ar|(?:aankd|aankad|data).*kaha|માપ|જમીન|પશુ|વસ્તી|માટી/i],
  ['money', /earn|income|gross|net|price|household|cost|कमाई|आमदनी|आय|बचत|मुनाफ|लाभ|फायद|फ़ायद|पैस|खर्च|रुप[यए]|दाम|मूल्य|कीमत|कमाए|कमाएँ|kama[aiy]|kamaenge|aamdani|munaf|fay[de]|paisa|paise|kharch|keemat|kimat|daam|kitna milega|શુદ્ધ|આવક|કમાણી|કિંમત|ખર્ચ/i],
]
const topicFor = (q: string) => topics.find(([, match]) => match.test(q))?.[0]
const fieldAliases: Partial<Record<VillageField, RegExp>> = {
  households: /कितने परिवार|परिवारों की संख्या|कितने घर|kitne (?:ghar|pari?[vw]a{1,2}r)|pari?[vw]a{1,2}r ki sankhya/i,
  population: /आबादी|कितने लोग|aabadi|jansankhya|kitne log/i,
  socTCHa: /soil|मिट्टी|mitti|માટી/i,
}
const screenTopics: Record<string, Topic> = {
  '/pooling': 'pool', '/brief': 'brief', '/methodology': 'method', '/carbon': 'carbon', '/offer': 'offer',
  '/data': 'confidence', '/readiness': 'readiness', '/assumptions': 'assumptions',
}

function fieldUnit(key: VillageField): TKey {
  if (key === 'households' || key === 'population') return `unit.${key}`
  if (key === 'socTCHa') return 'unit.tcha'
  return key.endsWith('Ha') ? 'unit.ha' : 'unit.head'
}

function moneyValues(s: ScenarioResult) {
  return {
    annualNetINR: Math.round(s.net), annualNetPerHouseholdINR: Math.round(s.netPerHousehold),
    annualGrossINR: Math.round(s.gross), lifetimeNetINR: Math.round(s.netOverContract),
    annualAggregatorCutINR: Math.round(s.aggregatorCut), annualVillageCostsINR: Math.round(s.costsToVillage),
    annualCredits: Number(s.credits.toFixed(2)), INRPerCredit: s.price,
  }
}

const scenarios = ['low', 'mid', 'high'] as const
function ledger(results: ScenarioSet, scope: string, years: number) {
  return { scope, contractYears: years, scenarios: Object.fromEntries(scenarios.map(k => [k, moneyValues(results[k])])) }
}

// Deliberately bounded grammar. Relative changes and multiple changes need clarification.
function hypothetical(question: string): number | 'unsupported' | null {
  const q = question.trim().toLowerCase().replace(/[०-९]/g, c => String(c.charCodeAt(0) - 0x966))
    .replace(/[૦-૯]/g, c => String(c.charCodeAt(0) - 0xae6))
  if (!/\b(?:if|agar|yadi)\b|suppos|hypothetical|अगर|यदि|मान लें|ધારો|જો\s/.test(q)) return null
  const absolute = q.match(/^(?:what if|if|suppose) (?:the )?(?:(?:central|carbon|credit) )*(?:price|price per credit) (?:is|was|were|becomes|changes to|goes to|falls to|rises to)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)(?:\s*(?:rupees|inr|per credit|\/credit))*[?!. ]*$/i)
    ?? q.match(/^(?:अगर|यदि|मान लें) (?:कार्बन|क्रेडिट)(?: क्रेडिट)? (?:की कीमत|की क़ीमत|का दाम|का मूल्य|का भाव|का रेट)\s*₹?\s*(\d+(?:\.\d{1,2})?)\s*(?:रुपये?|रुपए)? (?:हो|होगी|हो जाए)(?:[,،]? तो(?: (?:कितनी कमाई होगी|क्या होगा))?)?[?।. ]*$/)
    ?? q.match(/^(?:agar|yadi) (?:carbon|credit)(?: credit)? (?:ki (?:keemat|kimat)|ka (?:daam|rate|bhav)|price)\s*₹?\s*(\d+(?:\.\d{1,2})?)\s*(?:rupees|rupaye|rupay|rs)? (?:ho|ho jaye)(?:,? (?:to|toh)(?: (?:kitni kamai hogi|kya hoga))?)?[?. ]*$/)
    ?? q.match(/^જો (?:કાર્બન|ક્રેડિટ)(?:ની કિંમત|નો ભાવ)\s*₹?\s*(\d+(?:\.\d{1,2})?)\s*(?:રૂપિયા)? (?:હોય|થાય)(?: તો)?[?!. ]*$/)
  const value = absolute ? Number(absolute[1]) : NaN
  return Number.isFinite(value) && value >= 0 && value <= 100000 ? value : 'unsupported'
}

export function buildContext({ village, analysis, state, path, question, previousQuestion = '', t }: Request): Grounding {
  const facts: ChatFact[] = []
  const context: Record<string, unknown> = {
    screen: path, village: village?.name ?? null, earningsGuaranteed: false,
    qualification: 'Screening estimates only. The app does not establish registration, issuance, payment or actual eligibility.',
    missingFacts: 'If the requested fact is absent from this context, say what is missing. Never infer a number or an official status.',
  }
  const placeSearch = /खोज(?:ें|ो|िए|ना)|ढू[ँं]ढ|तलाश कर|दिखा(?:ओ|इए|एं)|\b(?:khoj\w*|dhund\w*|dhoond\w*|dikhao)\b/i.test(question)
    || /(?:find|search|show).*?(?:village|panchayat)/i.test(question)
  if (placeSearch && (!topicFor(question) || /ग्राम पंचायत|गा[ँं]व|जिल[ाे]|ज़िल[ाे]|village|gaon|panchayat/i.test(question))) {
    const results = searchVillages(question, 6)
    // A non-place query can also contain "खोजें". Keep its normal topic when the directory has no match.
    if (results.length || !topicFor(question)) {
      const labels = results.map(hit => state.lang === 'hi' ? hit.labelHi : hit.label)
      return {
        localAnswer: state.lang === 'hi' ? (results.length ? 'गाँव की सूची में ये परिणाम मिले हैं। विवरण खोलने के लिए गाँव चुनें।' : 'गाँव की सूची में यह नाम नहीं मिला। गाँव या ज़िले की दूसरी वर्तनी आज़माएँ।') : undefined,
        context: { ...context, directorySearch: { scope: 'illustrative in-app village directory', results: labels, limit: 6, picker: '/select' } },
        facts: results.map((hit, index) => ({label: labels[index], value: t('app.chooseVillage'), href: '/select?q=' + hit.lgdCode})),
      }
    }
  }
  if (!village || !analysis) return { context: { ...context, picker: '/select', workflow: 'Select a village or enter a custom profile, review assumptions and methodology screening, compare income scenarios, test an offer or pool and print a decision brief.' }, facts }
  context.profileKind = village.kind
  context.inputProvenance = [...new Set(Object.values(village.fields).map(f => f.provenance))]
  context.methodologyVerification = METHODOLOGY_NOTE

  const screen = screenTopics[path] ?? 'money'
  const mentionsField = (key: VillageField) => question.toLowerCase().includes(t(`field.${key}`).toLowerCase())
    || fieldAliases[key]?.test(question)
  const mentionedField = VILLAGE_FIELDS.find(mentionsField)
  const starters: [TKey, Topic][] = [['ask.source', 'carbon'], ['ask.offer', 'offer'], ['ask.pool', 'pool'], ['ask.money', 'money'], ['ask.prompt', 'money']]
  const starter = starters.find(([key]) => t(key) === question.trim())?.[1]
  const currentTopic = starter ?? topicFor(question) ?? (mentionedField ? 'carbon' : undefined)
  const topic = currentTopic ?? topicFor(previousQuestion) ?? screen
  const sim = hypothetical(question)
  const isPool = topic === 'pool' || (screen === 'pool' && topic === 'money')
  const isOffer = topic === 'offer' || ((screen === 'brief' || screen === 'offer') && (topic === 'money' || topic === 'brief'))
  const settings = typeof sim === 'number' ? { ...state.settings, price: { ...state.settings.price, mid: sim } } : state.settings
  const a = typeof sim === 'number' ? analyse(village, settings) : analysis
  const hypotheticalLabel = { en: 'What if', hi: 'अगर ऐसा हो', gu: 'ધારણા બદલીએ તો' }[state.lang]
  const villageLabel = state.lang === 'hi' ? village.nameHi : village.name
  const add = (label: string, value: string, href: string) => facts.push({ label, value, href })
  if (typeof sim === 'number') {
    context.hypothetical = { saved: false, input: 'central INR per credit', original: state.settings.price.mid, proposed: sim }
    add(`${hypotheticalLabel} · ${t('money.row.price')}`, inr(sim, state.lang), '/money')
  } else if (sim === 'unsupported' && (!isPool || /price|rate|INR|₹|\$|कीमत|કિંમત/i.test(question))) {
    context.hypothetical = 'No simulation run. Supported: a single absolute central carbon price from 0 to 100000 INR per credit. Ask the user to specify one. Do not estimate a hypothetical result.'
  }
  const prefix = typeof sim === 'number' ? hypotheticalLabel + ' · ' : ''
  const sc: Scenario = /pessimistic|worst|निराशावादी|न्यूनतम|નિરાશાવાદી|ઓછામાં/.test(question.toLowerCase()) ? 'low'
    : /optimistic|best case|आशावादी|अधिकतम|આશાવાદી|વધુમાં/.test(question.toLowerCase()) ? 'high' : 'mid'
  const fact = (label: string, amount: number, scope: string, href: string) =>
    add(`${prefix}${scope} · ${t(`sc.${sc}`)} · ${label}`, inr(amount, state.lang), href)

  if (topic === 'confidence') {
    context.confidence = { scope: village.name, scale: '0–100 screening score', ...a.confidence, explanation: t('data.confBody') }
    add(t('overview.confidence'), `${num(a.confidence.overall)}/100`, '/data')
  } else if (topic === 'readiness') {
    const nonAssumptions = Object.values(village.fields).filter(f => f.provenance !== 'assumption').length
    const selected = state.pool.map(resolveVillage).filter((v): v is VillageProfile => v !== null)
    const centralPooledNet = selected.length ? poolAnalysis([village, ...selected], settings).pooled.mid.net : null
    context.readiness = {
      enteredOrDatasetFields: nonAssumptions, totalFields: VILLAGE_FIELDS.length,
      eligibleScreenedPathways: a.eligibleCount, centralEarningsPositive: a.scenarios.mid.net > 0 || (centralPooledNet ?? 0) > 0,
      confidenceScoreOutOf100: a.confidence.overall, mediumConfidence: a.confidence.overall >= 40, offerChecked: Boolean(state.offerCheckedAt),
      userCheckedItems: Object.keys(state.readiness).filter(id => state.readiness[id]).map(id => t(`ready.i.${id}` as TKey)),
    }
    add(t('ready.autoTitle'), t('ready.auto.money') + ' · ' + t(a.scenarios.mid.net > 0 || (centralPooledNet ?? 0) > 0 ? 'ready.yes' : 'ready.no'), '/readiness')
  } else if (topic === 'breakEven') {
    const be = a.breakEven
    context.centralBreakEven = {scope: village.name, scenario: 'central', annualCreditsNeeded: be.creditsNeeded, annualEligibleMitigationNeededTCO2e: be.mitigationNeeded, agroforestryOnlyHectaresNeeded: be.agroforestryHaNeeded, cattleOnlyHeadNeeded: be.cattleNeeded, clears: be.clears}
    if (be.creditsNeeded !== null) add(t('money.breakEvenTitle'), `${num(be.creditsNeeded)} ${t('unit.creditsYr')}`, '/money')
  } else if (topic === 'assumptions') {
    const all = Object.values(ASSUMPTIONS)
    const specific = all.filter(v => question.toLowerCase().includes(v.id.toLowerCase()) || question.toLowerCase().includes(v.label.toLowerCase()))
    const models = specific.length ? specific : [ASSUMPTIONS.carbonPrice, ASSUMPTIONS.creditableFraction, ASSUMPTIONS.aggregatorShare, ASSUMPTIONS.contractYears]
    context.modelDefaults = models.map(({id, label, value, low, high, unit, source, year, verified}) => ({id, label, value, low, high, unit, source, year, verified}))
    context.currentSettings = {priceINRPerCredit: settings.price, creditableFraction: settings.creditableFraction, aggregatorFractionOfGross: settings.aggregatorShare, contractYears: settings.durationYears, costBearer: settings.costBearer, includesFutureMethods: settings.includeFuture, changedFromDefaults: changedSettings(settings)}
    add(`${t('sc.mid')} · ${t('money.row.price')}`, inr(settings.price.mid, state.lang), '/money')
  } else if (topic === 'method') {
    context.methods = a.matches.map(({entry, category}) => ({name: entry.name[state.lang], recordedStatus: entry.status, statusVerified: entry.statusVerified, screening: category, lastVerified: entry.lastVerified}))
    add(t('meth.eligible'), num(a.eligibleCount), '/methodology')
  } else if (topic === 'carbon' || (screen === 'carbon' && !topicFor(question))) {
    const fields = VILLAGE_FIELDS.map(key => {
      const f = village.fields[key]
      // A SoilGrids response URL includes the location, which the assistant does not need.
      return {field: key, ...f, source: f.source.split('(https:')[0].trim(), unit: t(fieldUnit(key))}
    })
    const targeted = fields.filter(f => mentionsField(f.field))
    context.fields = targeted.length ? targeted : fields
    context.mitigation = {scope: village.name, unit:'t CO₂e/year', byActivity: a.mitigation.byActivity, total: a.mitigation.total, creditEligible: a.creditMitigation}
    context.soilStock = {scope: village.name, stockTCO2e: a.soilStock, period:'existing stock; not annual credits'}
    for (const f of targeted) add(t(`field.${f.field}`), `${num(f.value, 2)} ${f.unit} · ${t(`prov.${f.provenance}`)}`, '/carbon')
    if (!targeted.length && !starter) add(`${t(`sc.${sc}`)} · ${t('carbon.potentialTitle')}`, `${num(a.mitigation.total[sc], 1)} ${t('unit.tco2eYr')}`, '/carbon')
  } else {
    context.scenarioAssumptions = {priceINRPerCredit: settings.price, creditableFraction: settings.creditableFraction,
      aggregatorFractionOfGross: settings.aggregatorShare, costBearer: settings.costBearer, includesFutureMethods: settings.includeFuture,
      changedFromDefaults: changedSettings(settings), sources: '/assumptions'}
    context.standalone = ledger(a.scenarios, village.name, settings.durationYears)
    context.screeningVerdict = a.verdict
    context.netCalculation = 'Eligible mitigation × creditable fraction × price produces gross revenue; subtract the aggregator cut and annual costs borne by the village. Divide net by households for annual per-household income.'
    context.households = {count: a.inputs.households, scope: village.name, provenance: village.fields.households.provenance}
    if (/why|source|where|कैसे|क्यों|स्रोत|કેવી રીતે|શા માટે|સ્ત્રોત/i.test(question)) {
      context.priceBasis = changedSettings(settings).price ? 'User-modified price scenario' : ASSUMPTIONS.carbonPrice.source
      context.centralBreakEven = {scope: village.name, annualCreditsNeeded: a.breakEven.creditsNeeded, clears: a.breakEven.clears}
      context.countedActivities = a.activities
    }
    const offer = isOffer && state.offerCheckedAt ? offerResult(a, state.offer) : null
    if (isOffer) context.checkedOffer = offer ? {
      checkedAt: state.offerCheckedAt, verdict: offer.verdict, findings: offer.findings.map(f => t(`offer.f.${f.id}` as TKey, f.params)),
      flags: offer.redFlags.map(f => t(`offer.flag.${f.id}` as TKey, f.params)),
      terms: state.offer, results: ledger(offer.scenarios, village.name, state.offer.contractYears),
    } : null
    const result = (offer?.scenarios ?? a.scenarios)[sc]
    const href = offer ? '/offer' : '/money'
    const scope = offer ? `${villageLabel} · ${t('nav.offer')}` : villageLabel
    fact(t('money.headline'), result.net, scope, href)
    if (isPool) {
      const members = [village, ...[...new Set(state.pool)].filter(id => id !== village.id)
        .map(resolveVillage).filter((v): v is VillageProfile => v !== null)]
      context.selectedPool = null
      if (members.length > 1) {
        const names = members.map(v => state.lang === 'hi' ? v.nameHi : v.name).join(', ')
        const p = poolAnalysis(members, settings)
        context.selectedPool = {members: members.map(v => v.name), results: ledger(p.pooled, names, settings.durationYears),
          centralClearsBreakEven: p.pooledClears, eligibleActivities: p.activities}
        fact(`${t('pool.together')} · ${t('app.perYear')}`, p.pooled[sc].net, names, '/pooling')
        fact(t('pool.colTogether'), p.pooled[sc].netPerHousehold, names, '/pooling')
      }
    } else {
      fact(t('money.headlineHH'), result.netPerHousehold, scope, href)
      if (typeof sim !== 'number' && /price|कीमत|मूल्य|કિંમત/i.test(question))
        fact(t('money.row.price'), result.price, scope, href)
      if (/gross|सकल|કુલ આવક/i.test(question)) fact(`${t('money.row.gross')} · ${t('app.perYear')}`, result.gross, scope, href)
      if (offer || screen === 'brief' || /contract|lifetime|अनुबंध|करार|કરાર/i.test(question))
        fact(t('overview.overContract', {n: offer ? state.offer.contractYears : settings.durationYears}), result.netOverContract, scope, href)
    }
  }
  // Answer this narrow lookup directly from the same ledger used on the Money screen.
  const simpleIncome = /^(?:(?:हमारे|मेरे|इस) )?गा[ँं]व (?:की|को) (?:साल में |हर साल |सालाना |वार्षिक )?(?:शुद्ध )?(?:कमाई|आय|आमदनी|पैसा) कितन[ाी] (?:हो सकती है|होगी|होगा|है|मिलेगा)[?।.! ]*$/u
  if (state.lang === 'hi' && ['/overview', '/money', '/carbon'].includes(path)
      && (simpleIncome.test(question.trim()) || question.trim() === t('ask.prompt'))) {
    const net = a.scenarios.mid.net
    const amount = inr(Math.abs(net), 'hi')
    const outcome = net < 0 ? `${amount} का शुद्ध घाटा` : `${amount} की शुद्ध आय`
    return { context, facts, localAnswer: `मौजूदा मान्यताओं के अनुसार ${villageLabel} के लिए केंद्रीय अनुमान सालाना ${outcome} है। वास्तविक रकम कार्बन की कीमत, जारी क्रेडिट और खर्चों पर निर्भर करेगी।` }
  }
  return { context, facts }
}

// Gram Panchayat picker data for the two pilot districts (Mandla, MP and Dahod, GJ)
// and a few neighbouring districts.
//
// HONESTY NOTE: the LGD codes and coordinates below are ILLUSTRATIVE. They were
// typed in by the original team in the style of Local Government Directory
// codes and are not an extract from lgdirectory.gov.in. Replace this file with a
// real LGD extract (https://lgdirectory.gov.in, Government Open Data Licence –
// India) before relying on codes or distances.
//
// `profileId` links to an illustrative village profile in illustrativeVillages.json.

export interface GP {
  lgdCode: string
  name: string
  nameHi?: string
  profileId?: string // links to an illustrative profile (not a measured dataset)
  lat?: number
  lon?: number
}

export interface Block {
  lgdCode: string
  name: string
  nameHi?: string
  gramPanchayats: GP[]
}

export interface District {
  lgdCode: string
  name: string
  nameHi?: string
  blocks: Block[]
}

export interface StateEntry {
  lgdCode: string
  name: string
  nameHi?: string
  districts: District[]
}

// ---------------------------------------------------------------------------
// PILOT STATE 1 — MADHYA PRADESH (Mandla district in full detail)
// ---------------------------------------------------------------------------

const mandla: District = {
  lgdCode: '445',
  name: 'Mandla',
  nameHi: 'मंडला',
  blocks: [
    {
      lgdCode: '4451',
      name: 'Bichhiya',
      nameHi: 'बिछिया',
      gramPanchayats: [
        { lgdCode: '143892', name: 'Jamgaon', nameHi: 'जामगाँव', profileId: 'jamgaon', lat: 22.44, lon: 80.78 },
        { lgdCode: '143905', name: 'Kuknamal', nameHi: 'कुकनमाल', profileId: 'kuknamal', lat: 22.49, lon: 80.83 },
        { lgdCode: '143912', name: 'Bichhiya Rural', nameHi: 'बिछिया ग्रामीण', profileId: 'bichhiya_rural', lat: 22.46, lon: 80.81 },
        { lgdCode: '143921', name: 'Ghughri', nameHi: 'घुघरी', lat: 22.55, lon: 80.88 },
        { lgdCode: '143934', name: 'Padmi', nameHi: 'पदमी', lat: 22.41, lon: 80.74 },
      ],
    },
    {
      lgdCode: '4452',
      name: 'Nainpur',
      nameHi: 'नैनपुर',
      gramPanchayats: [
        { lgdCode: '144010', name: 'Sijhora', nameHi: 'सिझोरा', lat: 22.42, lon: 80.55 },
        { lgdCode: '144023', name: 'Binaiki', nameHi: 'बिनैकी', lat: 22.38, lon: 80.61 },
        { lgdCode: '144037', name: 'Karanjiya', nameHi: 'करंजिया', lat: 22.35, lon: 80.5 },
      ],
    },
    {
      lgdCode: '4453',
      name: 'Mandla (Rural)',
      nameHi: 'मंडला (ग्रामीण)',
      gramPanchayats: [
        { lgdCode: '144101', name: 'Deorikala', nameHi: 'देवरीकला', lat: 22.6, lon: 80.37 },
        { lgdCode: '144115', name: 'Padariya', nameHi: 'पड़रिया', lat: 22.63, lon: 80.42 },
        { lgdCode: '144128', name: 'Sahijani', nameHi: 'सहिजनी', lat: 22.57, lon: 80.33 },
      ],
    },
  ],
}

const balaghat: District = {
  lgdCode: '446',
  name: 'Balaghat',
  nameHi: 'बालाघाट',
  blocks: [
    {
      lgdCode: '4461',
      name: 'Baihar',
      nameHi: 'बैहर',
      gramPanchayats: [
        { lgdCode: '145010', name: 'Garrah', nameHi: 'गर्रा', lat: 22.1, lon: 80.55 },
        { lgdCode: '145024', name: 'Bakoda', nameHi: 'बकोड़ा', lat: 22.06, lon: 80.6 },
      ],
    },
    {
      lgdCode: '4462',
      name: 'Lanji',
      nameHi: 'लांजी',
      gramPanchayats: [
        { lgdCode: '145110', name: 'Kinhi', nameHi: 'किन्ही', lat: 21.75, lon: 80.7 },
        { lgdCode: '145123', name: 'Mohgaon', nameHi: 'मोहगाँव', lat: 21.71, lon: 80.66 },
      ],
    },
  ],
}

const dindori: District = {
  lgdCode: '447',
  name: 'Dindori',
  nameHi: 'डिंडोरी',
  blocks: [
    {
      lgdCode: '4471',
      name: 'Shahpura',
      nameHi: 'शहपुरा',
      gramPanchayats: [
        { lgdCode: '146010', name: 'Bijauri', nameHi: 'बिजौरी', lat: 22.9, lon: 80.85 },
        { lgdCode: '146024', name: 'Dhamangaon', nameHi: 'धामनगाँव', lat: 22.86, lon: 80.9 },
      ],
    },
    {
      lgdCode: '4472',
      name: 'Karanjia',
      nameHi: 'करंजिया',
      gramPanchayats: [
        { lgdCode: '146110', name: 'Ranikhera', nameHi: 'रानीखेड़ा', lat: 22.75, lon: 81.05 },
      ],
    },
  ],
}

const madhyaPradesh: StateEntry = {
  lgdCode: '23',
  name: 'Madhya Pradesh',
  nameHi: 'मध्य प्रदेश',
  districts: [mandla, balaghat, dindori],
}

// ---------------------------------------------------------------------------
// PILOT STATE 2 — GUJARAT (Dahod district in full detail)
// ---------------------------------------------------------------------------

const dahod: District = {
  lgdCode: '474',
  name: 'Dahod',
  nameHi: 'दाहोद',
  blocks: [
    {
      lgdCode: '4741',
      name: 'Zalod',
      nameHi: 'झालोद',
      gramPanchayats: [
        { lgdCode: '215680', name: 'Sukhsar', nameHi: 'सुखसर', profileId: 'sukhsar', lat: 22.98, lon: 74.15 },
        { lgdCode: '215694', name: 'Chosala', nameHi: 'चोसाला', profileId: 'chosala', lat: 23.02, lon: 74.18 },
        { lgdCode: '215705', name: 'Zalod Rural', nameHi: 'झालोद ग्रामीण', profileId: 'zalod_rural', lat: 22.95, lon: 74.12 },
        { lgdCode: '215718', name: 'Bhiloda', nameHi: 'भिलोड़ा', lat: 23.05, lon: 74.22 },
        { lgdCode: '215722', name: 'Sanjeli', nameHi: 'संजेली', lat: 22.9, lon: 74.08 },
      ],
    },
    {
      lgdCode: '4742',
      name: 'Garbada',
      nameHi: 'गरबाड़ा',
      gramPanchayats: [
        { lgdCode: '215810', name: 'Kakadkhila', nameHi: 'ककड़खीला', lat: 22.78, lon: 74.05 },
        { lgdCode: '215824', name: 'Simamora', nameHi: 'सीमामोरा', lat: 22.82, lon: 74.1 },
      ],
    },
    {
      lgdCode: '4743',
      name: 'Dahod (Rural)',
      nameHi: 'दाहोद (ग्रामीण)',
      gramPanchayats: [
        { lgdCode: '215910', name: 'Chhayan', nameHi: 'छायन', lat: 22.85, lon: 74.28 },
        { lgdCode: '215924', name: 'Kharedi', nameHi: 'खरेड़ी', lat: 22.88, lon: 74.32 },
      ],
    },
  ],
}

const panchmahal: District = {
  lgdCode: '475',
  name: 'Panchmahal',
  nameHi: 'पंचमहल',
  blocks: [
    {
      lgdCode: '4751',
      name: 'Halol',
      nameHi: 'हालोल',
      gramPanchayats: [
        { lgdCode: '216010', name: 'Jambughoda', nameHi: 'जंबूघोड़ा', lat: 22.35, lon: 73.7 },
        { lgdCode: '216024', name: 'Kansa', nameHi: 'कंसा', lat: 22.5, lon: 73.47 },
      ],
    },
  ],
}

const gujarat: StateEntry = {
  lgdCode: '24',
  name: 'Gujarat',
  nameHi: 'गुजरात',
  districts: [dahod, panchmahal],
}

export const states: StateEntry[] = [madhyaPradesh, gujarat]

// ---- helpers ----

export interface VillageRef {
  state: StateEntry
  district: District
  block: Block
  gp: GP
}

export function findGP(lgdCode: string): VillageRef | null {
  for (const state of states) {
    for (const district of state.districts) {
      for (const block of district.blocks) {
        for (const gp of block.gramPanchayats) {
          if (gp.lgdCode === lgdCode) return { state, district, block, gp }
        }
      }
    }
  }
  return null
}

export interface SearchHit {
  lgdCode: string
  label: string
  labelHi: string
  hasProfile: boolean
}

function searchText(value: string) {
  return value.normalize('NFKD').toLowerCase()
    .replace(/ँ/gu, 'ं').replace(/[़\u200c\u200d]/gu, '')
    .replace(/[०-९]/gu, digit => String(digit.charCodeAt(0) - 0x966))
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

const directory = states.flatMap(state => state.districts.flatMap(district =>
  district.blocks.flatMap(block => block.gramPanchayats.map(gp => {
    const places = [gp, block, district, state]
    const hit: SearchHit = {
      lgdCode: gp.lgdCode,
      label: `${gp.name} — ${block.name}, ${district.name}, ${state.name}`,
      labelHi: `${gp.nameHi ?? gp.name} — ${block.nameHi ?? block.name}, ${district.nameHi ?? district.name}, ${state.nameHi ?? state.name}`,
      hasProfile: Boolean(gp.profileId),
    }
    return {
      hit, names: [gp.name, gp.nameHi ?? gp.name].map(searchText),
      searchable: searchText(places.flatMap(place => [place.name, place.nameHi ?? '']).join(' ') + ' ' + gp.lgdCode),
    }
  }))
))

// Spoken searches often include the level of government and a polite command.
// Keep the place-name tokens, including both scripts in a mixed-language query.
const directoryWords = new Set(searchText(
  'गाँव ग्राम पंचायत जिला जिले ब्लॉक राज्य में का के की को से और मुझे हमारा मेरा है हैं चाहिए दिखाओ दिखाएं दिखाइए बताओ खोजें खोजो खोजिए ढूँढो ढूँढें ढूँढिए खोजना तलाश करो करें कृपया ' +
  'gaon gaonv ganv gaav gram panchayat jila zila jile zile ka ki ke mein me ko hai mujhe khojo khojen dhundo dikhao ' +
  'search find for show me village villages panchayats district block in'
).split(' '))

export function searchVillages(query: string, limit = 20): SearchHit[] {
  const q = searchText(query)
  if (q.length < 2 || limit <= 0) return []
  const keywords = q.split(' ').filter(word => !directoryWords.has(word))
  const words = keywords.length ? keywords : q.split(' ')
  return directory.filter(row => words.every(word => row.searchable.includes(word)))
    .sort((a, b) => Number(b.names.includes(q)) - Number(a.names.includes(q)))
    .slice(0, limit).map(row => row.hit)
}

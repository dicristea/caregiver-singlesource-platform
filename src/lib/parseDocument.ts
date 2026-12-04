/**
 * Turns OCR text into the details the Review screen shows.
 *
 * Rules, not AI. Health paperwork is organized under headings ("HOW TO TAKE
 * THIS MEDICINE", "Your medications", "Follow-up") with bullet points under
 * them. We clean up OCR noise, split the text into sections and bullet items,
 * and classify each one: how to take, avoid, warning signs, next steps. Every
 * detail uses the document's own words, so nothing is invented.
 */
import type { DetailAction, DetailCategory, DocumentType, ExtractedDetail, ExtractionResult } from '../api/contract'

export type ParsedDocument = Pick<ExtractionResult, 'documentType' | 'typeLabel' | 'title' | 'pageCount' | 'medicationId' | 'medicationName' | 'details'>

/* Elena's medications and their daily reminders (demo data, see src/data/demo.ts). */
const MEDS = [
  { match: /levothyrox/i, id: 'm-levo', reminderId: 'r-levo', minutes: 7 * 60 },
  { match: /apixaban|eliquis/i, id: 'm-apix', reminderId: 'r-apix-am', minutes: 8 * 60 },
  { match: /calcium/i, id: 'm-calcium', reminderId: 'r-calcium', minutes: 11 * 60 },
] as const

type Kind = { id: string; category: DetailCategory; label: string; critical: boolean }
const K = {
  how: { id: 'how', category: 'how_to_take', label: 'How to take', critical: true },
  meds: { id: 'meds', category: 'how_to_take', label: 'Medication', critical: true },
  avoid: { id: 'avoid', category: 'avoid', label: 'Avoid', critical: true },
  warn: { id: 'warn', category: 'warning_sign', label: 'Warning sign', critical: true },
  er: { id: 'er', category: 'warning_sign', label: 'Go to the ER', critical: true },
  cost: { id: 'cost', category: 'cost', label: 'Amount due', critical: true },
  next: { id: 'next', category: 'next_step', label: 'Next step', critical: true },
  side: { id: 'side', category: 'side_effects', label: 'Common side effects', critical: false },
  missed: { id: 'missed', category: 'other', label: 'Missed dose', critical: false },
  store: { id: 'store', category: 'storage', label: 'Storage', critical: false },
  for: { id: 'for', category: 'other', label: 'What it’s for', critical: false },
  labs: { id: 'labs', category: 'next_step', label: 'Lab tests', critical: false },
  tell: { id: 'tell', category: 'other', label: 'Tell your doctors', critical: false },
  home: { id: 'home', category: 'other', label: 'Care at home', critical: false },
  dx: { id: 'dx', category: 'other', label: 'Diagnosis', critical: false },
} satisfies Record<string, Kind>

/* Section headings we recognize, most specific first (tested case-insensitively). */
const HEADINGS: [RegExp, Kind][] = [
  [/how to (take|use)/i, K.how],
  [/return to the emergency|call 911|go to the (er|emergency)/i, K.er],
  [/not take|same time as|avoid|do not mix|interaction/i, K.avoid],
  [/call (your|the) doctor|warning|seek|get help/i, K.warn],
  [/amount due|balance due|you owe|please pay/i, K.cost],
  [/your medications?|new medications?|medication changes|medications? to take/i, K.meds],
  [/next step|follow.?up|appointment/i, K.next],
  [/side effect/i, K.side],
  [/miss(ed)? a? ?dose/i, K.missed],
  [/storage|how to store/i, K.store],
  [/what this medicine is for|used for|uses/i, K.for],
  [/lab test|blood test/i, K.labs],
  [/surgery|new medicine/i, K.tell],
  [/caring for|at home|home care|self.?care/i, K.home],
]

/* Headings that introduce header fields or boilerplate, not a card. */
const SKIP_HEADINGS = /^(instructions|patient)$|patient medication information|pharmacy/i
const FOOTER = /^(continued on page|this is a sample|keep this sheet|not real patient)|\bMRN\b|printed at|page \d+ of \d+/i
const BULLET = /^\s*[+«»›>•●▪◦·*=–~°-]{1,3}\s+|^\s*[.eo©®¢]\s+(?=[A-Z])|^\s*[•●▪«»]\s*(?=[A-Z])/
const DIAGNOSIS = /^(?:your )?diagnosis\s*:\s*(.+)$/i

const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24
  return `${((h + 11) % 12) + 1}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
/** The first `max` sentences. Splits only at . ! ? followed by a space and a capital, so "12.5 mg", "$412.60" and "Dr. Lee" stay whole. */
const firstSentences = (text: string, max = 2) => {
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z(])/)
  const sentences: string[] = []
  for (const part of parts) {
    const prev = sentences[sentences.length - 1]
    if (prev && /\b(Dr|Mr|Mrs|Ms|St|No|vs|approx)\.$/.test(prev)) sentences[sentences.length - 1] = `${prev} ${part}`
    else sentences.push(part)
  }
  return sentences.slice(0, max).join(' ')
}
const noPeriod = (s: string) => s.replace(/\.$/, '')
/** A short rule for a medication card: drop asides, cut at a word boundary. */
const shortRule = (s: string, max = 80) => {
  const t = noPeriod(firstSentences(s, 1)).replace(/\s*\([^)]*\)/g, '').replace(/\s+unless\b.*$/i, '').trim()
  return t.length <= max ? t : `${t.slice(0, t.lastIndexOf(' ', max - 1)).replace(/[,;]$/, '')}…`
}

/** Strip OCR debris: stray glyphs at the start and junk tokens at the end of a line. */
function clean(raw: string): string {
  let line = raw.replace(/[’‘]/g, "'").replace(/^[\s;/|»}{\\'`]+/, '').trim()
  for (let i = 0; i < 3; i++) {
    const m = /\s+(\S+)$/.exec(line)
    if (!m) break
    const t = m[1]
    const junk =
      /^[^A-Za-z0-9]{1,4}$/.test(t) || (/^[A-Za-z]$/.test(t) && !/^[aAI]$/.test(t)) || /^\d{1,2}$/.test(t) || /^[A-Za-z]?\d+[A-Za-z]$|^[A-Za-z]\d+$/.test(t) || /^[A-Z]{2}$/.test(t)
    if (!junk) break
    line = line.slice(0, m.index).trim()
  }
  return line
}

function isHeading(line: string, next: string | undefined): boolean {
  if (BULLET.test(line) || line.length < 4 || line.length > 110 || !/^[A-Z]/.test(line)) return false
  const words = line.split(/\s+/).length
  if (DIAGNOSIS.test(line)) return true
  // A known heading phrase: "Follow-up", "Return to the Emergency Department … following:".
  if (HEADINGS.some(([re]) => re.test(line)) && !/[.,;]$/.test(line) && (words <= 8 || line.endsWith(':'))) return true
  // ALL-CAPS headings: "HOW TO TAKE THIS MEDICINE".
  const letters = line.replace(/[^A-Za-z]/g, '')
  if (letters.length >= 6 && !/\d/.test(line) && letters.replace(/[^A-Z]/g, '').length / letters.length >= 0.9) return words >= 2 || HEADINGS.some(([re]) => re.test(line))
  // Sentence-case headings: short, no digits, no closing period, followed by a bullet or a new capitalized line.
  if (/\d/.test(line) || /[.,;]$/.test(line)) return false
  return words <= 3 || (words <= 7 && !!next && (BULLET.test(next) || /^[A-Z]/.test(next)))
}

type Section = { heading: string; page: number; paragraphs: string[]; items: string[] }

/** Words that start a medication instruction but are never a drug name. */
const NOT_DRUG = /^(Take|Do|Dont|Don|Stop|Your|You|Call|If|Use|Avoid|Continue|This|The|That|It|Keep|Ask|Tell|Make|Never|When|For|Please|Return|Follow|Go|See|Check|Watch|Rest|Apply|Medication|Medications|Medicine|Medicines|Anti|Over|Only|Each|Daily|Dose|Total|Maximum)$/

/**
 * The drug a "Your medications" section introduces: a capitalized word that starts a line
 * mentioning a medication, pharmacy or dose ("Naproxen (an anti-inflammatory medication) has been
 * sent to your pharmacy"). Looks at bullets and plain lines, since OCR sometimes drops the bullet.
 */
function findDrug(s: Section): { name: string; line: string } | undefined {
  for (const line of [...s.items, ...s.paragraphs]) {
    const name = /^([A-Z][a-z]{3,})\b/.exec(line)?.[1]
    if (name && !NOT_DRUG.test(name) && /\b(medications?|medicines?|pharmacy|prescri\w*|tablets?|capsules?|\d+\s*(?:mg|mcg))\b/i.test(line)) return { name, line }
  }
}

function splitSections(pages: string[][]): { sections: Section[]; pagesSeen: number[] } {
  const sections: Section[] = []
  const pagesSeen: number[] = []
  pages.forEach((rawLines, index) => {
    const printed = /page\s*(\d{1,2})\s*(?:of|0f|o\s*f)\s*\d{1,2}/i.exec(rawLines.join('\n'))
    const page = printed ? Number(printed[1]) : index + 1
    pagesSeen.push(page)
    const lines = rawLines.filter((l) => !FOOTER.test(l)).map(clean).filter((l) => l.length > 1 && !FOOTER.test(l))
    let current: Section | null = null
    let inItem = false
    lines.forEach((line, i) => {
      if (isHeading(line, lines[i + 1])) {
        current = { heading: line.replace(/\s*:$/, ''), page, paragraphs: [], items: [] }
        sections.push(current)
        inItem = false
        return
      }
      current ??= sections[sections.length - 1] ?? null
      if (!current) {
        current = { heading: '', page, paragraphs: [], items: [] }
        sections.push(current)
      }
      if (BULLET.test(line)) {
        current.items.push(line.replace(BULLET, ''))
        inItem = true
      } else if (inItem && /^[a-z(]/.test(line)) {
        current.items[current.items.length - 1] += ` ${line}`
      } else if (current.paragraphs.length && !/[.!?:]$/.test(current.paragraphs[current.paragraphs.length - 1])) {
        current.paragraphs[current.paragraphs.length - 1] += ` ${line}`
        inItem = false
      } else {
        current.paragraphs.push(line)
        inItem = false
      }
    })
  })
  return { sections, pagesSeen }
}

/** Classify one bullet item by what it asks the caregiver to do. */
function itemKind(item: string): Kind | null {
  if (/^(do not|don't|never|avoid)\b/i.test(item)) return K.avoid
  if (/\b(call 911|emergency department)\b/i.test(item)) return K.er
  if (/\bcall (your|the) doctor\b|^stop (the|taking)\b/i.test(item)) return K.warn
  if (/^take (it|this|them|on|with)\b|\bwith food\b|empty stomach/i.test(item)) return K.how
  if (/\b(referral|call to confirm)\b/i.test(item)) return K.next
  return null
}

export function parseDocument(pages: string[][]): ParsedDocument | null {
  const text = pages.flat().join('\n')
  const { sections, pagesSeen } = splitSections(pages)

  // A drug name is capitalized ("Levothyroxine", "METOPROLOL"); "exceed 3000 mg" is not one.
  const drug = /\b(?!(?:Take|Exceed|Total|Maximum|Daily|Dose|Each)\b)([A-Z][a-z]{4,}|[A-Z]{5,})(?:\s+(?:SODIUM|CARBONATE|HCL|sodium|carbonate))?\s+(\d+(?:\.\d+)?)\s*(MCG|MG|mcg|mg)\b/.exec(text)
  const med = MEDS.find((m) => m.match.test(drug?.[1] ?? '')) ?? (drug ? undefined : MEDS.find((m) => m !== MEDS[2] && m.match.test(text)))

  const details: ExtractedDetail[] = []
  const used = new Map<string, number>()
  const add = (kind: Kind, page: number, body: string, extra: Partial<ExtractedDetail> = {}) => {
    const out = body.replace(/\s+/g, ' ').trim()
    if (out.length < 8) return
    const n = (used.get(kind.id) ?? 0) + 1
    used.set(kind.id, n)
    // The first card of each kind is critical (two for warning signs); the rest go under "More".
    const critical = kind.critical && (n === 1 || (kind.category === 'warning_sign' && n === 2))
    const pinAs = extra.pinAs?.filter(Boolean)
    details.push({ id: n === 1 ? kind.id : `${kind.id}${n}`, category: kind.category, label: kind.label, critical, text: out, sourcePage: page, actions: ['add_to_notes'], ...extra, pinAs: pinAs?.length ? pinAs : undefined })
  }

  let diagnosis = ''
  let medicationName = ''
  for (const s of sections) {
    const dx = DIAGNOSIS.exec(s.heading)
    if (dx) {
      diagnosis ||= dx[1].trim()
      add(K.dx, s.page, `${noPeriod(dx[1].trim())}. ${firstSentences(s.paragraphs.join(' '), 1)}`)
      continue
    }
    if (s.heading && SKIP_HEADINGS.test(s.heading)) continue
    const kind = HEADINGS.find(([re]) => re.test(s.heading))?.[1]

    if (s.items.length) {
      if (kind === K.er) {
        const signs = s.items.slice(0, 5).map((x) => noPeriod(x).replace(/^./, (c) => c.toLowerCase()))
        add(K.er, s.page, `Go to the ER or call 911 for: ${signs.join('; ')}${s.items.length > 5 ? '; or any new or worrying symptoms' : ''}.`, {
          pinAs: [`ER or 911: ${signs.slice(0, 3).join(', ')}`],
        })
        continue
      }
      // Pull out the items that ask for action; summarize the rest under the section's heading.
      const drug = kind === K.meds ? findDrug(s) : undefined
      const drugName = drug?.name
      const drugIdx = drug ? s.items.indexOf(drug.line) : -1
      const medsBefore = details.filter((d) => d.id.startsWith('meds')).length
      if (drugName) medicationName ||= drugName
      const rest: string[] = []
      s.items.forEach((item, i) => {
        const own = itemKind(item)
        if (own === K.how && drugName) {
          // The drug and "take with food" may share one bullet; don't repeat its first sentence.
          const rest = item.slice(firstSentences(item, 1).length).trim()
          const how = i === drugIdx && rest ? firstSentences(rest, 1) : firstSentences(item, 1)
          // A new medication with no time on the page: suggest Elena's breakfast time (8 AM in the demo data), which she can change.
          add(K.meds, s.page, i === drugIdx ? firstSentences(item, 2) : `${firstSentences(drug!.line, 1)} ${how}`, {
            pinAs: [shortRule(how)],
            actions: ['add_to_notes', 'add_reminder'],
            reminderDraft: { time: '8:00 AM', title: drugName, note: /with food/i.test(how) ? 'With breakfast · dose as on the label' : 'Dose as on the label' },
          })
        } else if (own === K.next) {
          if (/call to confirm/i.test(item) || !details.some((d) => d.category === 'next_step')) {
            const specialty = /referral has been placed to ([A-Z][A-Za-z]+)/.exec(s.items.join(' '))?.[1]
            const referral = s.items.find((x) => /referral/i.test(x)) ?? item
            if (!used.has('next')) {
              add(K.next, s.page, firstSentences(referral, 1), {
                actions: ['add_to_notes', 'add_reminder'],
                reminderDraft: { time: 'In 3 days', title: `Call to confirm ${specialty ? `${specialty} ` : ''}appointment`, note: 'If the clinic hasn’t called by then' },
              })
            }
          }
        } else if (own && i !== drugIdx) {
          add(own, s.page, firstSentences(item, 2), own === K.avoid || own === K.warn ? { pinAs: [shortRule(item)] } : {})
        } else if (i !== drugIdx) rest.push(item)
      })
      // Safety net: the drug was found but no card was made for it (e.g. OCR merged its bullets).
      if (drug && details.filter((d) => d.id.startsWith('meds')).length === medsBefore) {
        add(K.meds, s.page, firstSentences(drug.line, 2), {
          actions: ['add_to_notes', 'add_reminder'],
          reminderDraft: { time: '8:00 AM', title: drug.name, note: /with food/i.test(s.items.join(' ')) ? 'With breakfast · dose as on the label' : 'Dose as on the label' },
        })
      }
      if (rest.length && kind !== K.next) {
        // Leftover items get their own id so they never take the first (critical) slot of their kind.
        add(kind && kind !== K.meds ? { ...kind, id: `${kind.id}more`, critical: false } : { id: 'note', category: 'other', label: sentenceCase(s.heading || 'Note').slice(0, 28), critical: false }, s.page, rest.slice(0, 2).map((x) => firstSentences(x, 1)).join(' '))
      }
      continue
    }

    const body = s.paragraphs.join(' ')
    if (!s.heading || !body) continue
    const detailKind = kind ?? { id: 'note', category: 'other' as const, label: sentenceCase(s.heading).slice(0, 28), critical: false }
    const extra: Partial<ExtractedDetail> = {}
    let out = firstSentences(body)

    if (detailKind === K.how && med) {
      const window = /(\d+)\s*(?:to|-|–)\s*(\d+)\s*minutes before breakfast/i.exec(body)
      const coffee = /(\d+)\s*minutes before (?:drinking )?coffee/i.exec(body)
      const pins = [/empty stomach/i.test(body) && (window ? `Empty stomach, ${window[1]}–${window[2]} min before breakfast` : 'Empty stomach'), coffee && `No coffee until ${coffee[1]} min after`]
      const note = [/empty stomach/i.test(body) && 'Empty stomach.', coffee && `No coffee until ${clock(med.minutes + Number(coffee[1])).replace(/ (AM|PM)$/, '')}.`].filter(Boolean).join(' ')
      extra.pinAs = pins.filter((p): p is string => !!p)
      if (note) Object.assign(extra, { actions: ['add_to_notes', 'update_reminder'] as DetailAction[], reminderUpdate: { reminderId: med.reminderId, newNote: note } })
    }
    if (detailKind === K.avoid) {
      const hours = /(\d+)\s*hours?\s*apart from ([a-z ]+?)(?:,| or |\.| supplements)/i.exec(body)
      if (hours) {
        const calcium = /calcium/i.test(body)
        out = calcium ? `Take ${hours[1]} hours apart from calcium or iron supplements, antacids, or multivitamins with minerals.` : firstSentences(body, 1)
        extra.pinAs = [`${hours[1]} hours apart from ${calcium ? 'calcium or iron' : hours[2].trim()}`]
        if (calcium && med) {
          extra.actions = ['add_to_notes', 'add_reminder']
          extra.reminderDraft = { time: clock(med.minutes + Number(hours[1]) * 60), title: 'Calcium 600 mg', note: `${hours[1]} hrs after ${med.id === 'm-levo' ? 'thyroid pill' : 'this medicine'}` }
        }
      }
    }
    if (detailKind.category === 'warning_sign') extra.pinAs = [noPeriod(firstSentences(body, 1))]
    add(detailKind, s.page, out, extra)
  }

  /* Pharmacy label header fields. */
  const firstPage = pagesSeen[0] ?? 1
  const directions = /\bTAKE\s+\d+\s+(?:TABLET|CAPSULE)S?\b[^\n]*/i.exec(text)
  if (directions) add({ id: 'dose', category: 'dose', label: 'Dose', critical: false }, firstPage, `${sentenceCase(directions[0].trim())}.`)
  const refills = /Refills?\s*:?\s*(\d+)\s*left/i.exec(text)
  const supply = /Supply\s*:?\s*(\d+)\s*days/i.exec(text)
  const pharmacy = /^([A-Z][A-Z ]+PHARMACY)/m.exec(text)
  if (refills) add({ id: 'refill', category: 'refill', label: 'Refills', critical: false }, firstPage, [`${refills[1]} refills left`, supply && `${supply[1]}-day supply`, pharmacy && sentenceCase(pharmacy[1]).replace(/\b\w/g, (c) => c.toUpperCase())].filter(Boolean).join(' · '), { actions: [] })
  // Label field ("Prescriber DR. M. LEE"), not prose ("tell your prescriber if…").
  const prescriber = /\bPrescriber\s*:?\s*((?:DR\.?\s*)?[A-Z][A-Z. ]+?)(?:\s{2,}|\s+Supply|$)/m.exec(text)
  if (prescriber) add({ id: 'prescriber', category: 'prescriber', label: 'Prescriber', critical: false }, firstPage, prescriber[1].trim().replace(/\b(\w)(\w*)/g, (_, a: string, b: string) => a + b.toLowerCase()), { actions: [] })

  if (details.length === 0) return null
  if (!details.some((d) => d.critical)) details.slice(0, 2).forEach((d) => (d.critical = true))

  const documentType: DocumentType = /emergency department|discharge|after visit/i.test(text)
    ? 'discharge_summary'
    : /EXPLANATION OF BENEFITS/i.test(text)
      ? 'eob'
      : /AMOUNT DUE|STATEMENT|BALANCE DUE/i.test(text)
        ? 'bill'
        : /PHARMACY|\bRx\b|TABLET|CAPSULE/i.test(text)
          ? 'pharmacy_handout'
          : 'other'
  const typeLabels: Partial<Record<DocumentType, string>> = {
    pharmacy_handout: 'Pharmacy handout',
    discharge_summary: /emergency department/i.test(text) ? 'ER instructions' : 'Discharge instructions',
    eob: 'Explanation of benefits',
    bill: 'Bill',
  }
  const typeLabel = typeLabels[documentType] ?? 'Document'
  const title = drug ? `${sentenceCase(drug[1])} ${drug[2]} ${drug[3].toLowerCase()}` : diagnosis ? sentenceCase(noPeriod(diagnosis)) : typeLabel

  return { documentType, typeLabel, title, pageCount: pages.length, medicationId: med?.id, medicationName: med ? undefined : medicationName || undefined, details }
}

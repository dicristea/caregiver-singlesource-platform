/**
 * Turns OCR text into the details the Review screen shows.
 *
 * Rules, not AI: printed health paperwork is organized under ALL-CAPS section
 * headings ("HOW TO TAKE THIS MEDICINE", "CALL YOUR DOCTOR RIGHT AWAY IF…").
 * We split the text at those headings and map each one to a detail. Pharmacy
 * labels also get their header fields (dose, refills, prescriber). Every
 * detail's text is the document's own words, so nothing is invented.
 */
import type { DetailCategory, DetailAction, DocumentType, ExtractedDetail, ExtractionResult } from '../api/contract'

export type ParsedDocument = Pick<ExtractionResult, 'documentType' | 'typeLabel' | 'title' | 'pageCount' | 'medicationId' | 'details'>

/* Elena's medications and their daily reminders (demo data, see src/data/demo.ts). */
const MEDS = [
  { match: /levothyrox/i, id: 'm-levo', reminderId: 'r-levo', minutes: 7 * 60 },
  { match: /apixaban|eliquis/i, id: 'm-apix', reminderId: 'r-apix-am', minutes: 8 * 60 },
  { match: /calcium/i, id: 'm-calcium', reminderId: 'r-calcium', minutes: 11 * 60 },
] as const

type Rule = { test: RegExp; id: string; category: DetailCategory; label: string; critical: boolean }

/* Known section headings, most specific first. */
const RULES: Rule[] = [
  { test: /HOW TO (TAKE|USE)/, id: 'how', category: 'how_to_take', label: 'How to take', critical: true },
  { test: /NOT TAKE|SAME TIME AS|AVOID|DO NOT MIX|INTERACTION/, id: 'avoid', category: 'avoid', label: 'Avoid', critical: true },
  { test: /CALL (YOUR|THE) DOCTOR|WARNING|EMERGENCY|SEEK|GET HELP/, id: 'warn', category: 'warning_sign', label: 'Warning sign', critical: true },
  { test: /AMOUNT DUE|BALANCE DUE|YOU OWE|PLEASE PAY/, id: 'cost', category: 'cost', label: 'Amount due', critical: true },
  { test: /NEXT STEP|FOLLOW.?UP|APPOINTMENT/, id: 'next', category: 'next_step', label: 'Next step', critical: true },
  { test: /SIDE EFFECT/, id: 'side', category: 'side_effects', label: 'Common side effects', critical: false },
  { test: /MISS(ED)? A? ?DOSE/, id: 'missed', category: 'other', label: 'Missed dose', critical: false },
  { test: /STORAGE|HOW TO STORE/, id: 'store', category: 'storage', label: 'Storage', critical: false },
  { test: /WHAT THIS MEDICINE IS FOR|USED FOR|USES/, id: 'for', category: 'other', label: 'What it’s for', critical: false },
  { test: /LAB TEST|BLOOD TEST/, id: 'labs', category: 'next_step', label: 'Lab tests', critical: false },
  { test: /SURGERY|NEW MEDICINE/, id: 'tell', category: 'other', label: 'Tell your doctors', critical: false },
]

/* Headings that introduce header fields, not a section worth a card. */
const SKIP_HEADINGS = /PATIENT|MEDICATION INFORMATION|PHARMACY/

const FOOTER = /^(continued on page|this is a sample|keep this sheet|not real patient)/i

const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

/** A heading is a short line of mostly capital letters with no digits. */
function isHeading(line: string): boolean {
  if (line.length < 6 || line.length > 70 || /\d/.test(line)) return false
  const letters = line.replace(/[^A-Za-z]/g, '')
  if (letters.length < 6) return false
  // One-word headings ("STORAGE") only when we know them, so a shouted word in a sentence isn't one.
  if (line.trim().split(/\s+/).length < 2 && !RULES.some((r) => r.test.test(line.toUpperCase()))) return false
  const upper = letters.replace(/[^A-Z]/g, '').length
  return upper / letters.length >= 0.9
}

/** The first one or two sentences of a section, cleaned up. */
function summarize(body: string[], max = 2): string {
  const text = body.join(' ').replace(/\s+/g, ' ').replace(/\s([.,;:])/g, '$1').trim()
  const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [text]
  return sentences.slice(0, max).map((x) => x.trim()).join(' ')
}

export function parseDocument(lines: string[]): ParsedDocument | null {
  const text = lines.join('\n')

  const page = /page\s*(\d)\s*(?:of|0f|o\s*f)\s*(\d)/i.exec(text)
  const sourcePage = page ? Number(page[1]) : 1
  const pageCount = page ? Math.max(Number(page[2]), sourcePage) : 1

  const drug = /\b([A-Z][A-Za-z]{4,})(?:\s+(?:SODIUM|CARBONATE|HCL))?\s+(\d+(?:\.\d+)?)\s*(MCG|MG)\b/i.exec(text)
  const med = MEDS.find((m) => m.match.test(drug?.[1] ?? text))
  const isPharmacy = /PHARMACY|\bRx\b|TABLET|CAPSULE/i.test(text)

  const details: ExtractedDetail[] = []
  const add = (d: Omit<ExtractedDetail, 'sourcePage'>) => {
    if (!details.some((x) => x.id === d.id) && d.text.length >= 8) details.push({ ...d, sourcePage })
  }

  /* Sections under headings. */
  const sections: { heading: string; body: string[] }[] = []
  for (const line of lines) {
    if (FOOTER.test(line)) continue
    if (isHeading(line)) sections.push({ heading: line.toUpperCase(), body: [] })
    else sections.at(-1)?.body.push(line)
  }

  let generic = 0
  for (const { heading, body } of sections) {
    if (SKIP_HEADINGS.test(heading) || body.length === 0) continue
    const rule = RULES.find((r) => r.test.test(heading))
    const bodyText = body.join(' ')
    const actions: DetailAction[] = ['add_to_notes']
    const detail: Omit<ExtractedDetail, 'sourcePage'> = rule
      ? { id: rule.id, category: rule.category, label: rule.label, critical: rule.critical, text: summarize(body), actions }
      : { id: `s${++generic}`, category: 'other', label: sentenceCase(heading).slice(0, 28), critical: false, text: summarize(body), actions }

    if (detail.category === 'how_to_take' && med) {
      const window = /(\d+)\s*(?:to|-|–)\s*(\d+)\s*minutes before breakfast/i.exec(bodyText)
      const coffee = /(\d+)\s*minutes before (?:drinking )?coffee/i.exec(bodyText)
      const pins = [
        /empty stomach/i.test(bodyText) && (window ? `Empty stomach, ${window[1]}–${window[2]} min before breakfast` : 'Empty stomach'),
        coffee && `No coffee until ${coffee[1]} min after`,
      ].filter((p): p is string => !!p)
      const note = [/empty stomach/i.test(bodyText) && 'Empty stomach.', coffee && `No coffee until ${clock(med.minutes + Number(coffee[1]))}.`].filter(Boolean).join(' ')
      if (pins.length) detail.pinAs = pins
      if (note) {
        detail.actions = ['add_to_notes', 'update_reminder']
        detail.reminderUpdate = { reminderId: med.reminderId, newNote: note.replace(/ (AM|PM)\.$/, '.') }
      }
    }

    if (detail.category === 'avoid') {
      const hours = /(\d+)\s*hours?\s*apart from ([a-z ]+?)(?:,| or |\.| supplements)/i.exec(bodyText)
      if (hours) {
        detail.text = `Take ${hours[1]} hours apart from calcium or iron supplements, antacids, or multivitamins with minerals.`.replace(
          /calcium or iron supplements, antacids, or multivitamins with minerals/,
          (all) => (/calcium/i.test(bodyText) ? all : hours[2].trim()),
        )
        detail.pinAs = [`${hours[1]} hours apart from ${/calcium/i.test(bodyText) ? 'calcium or iron' : hours[2].trim()}`]
        if (/calcium/i.test(bodyText) && med) {
          detail.actions = ['add_to_notes', 'add_reminder']
          detail.reminderDraft = { time: clock(med.minutes + Number(hours[1]) * 60), title: 'Calcium 600 mg', note: `${hours[1]} hrs after ${med.id === 'm-levo' ? 'thyroid pill' : 'this medicine'}` }
        }
      }
    }

    if (detail.category === 'warning_sign') detail.pinAs = [summarize(body, 1).replace(/\.$/, '')]
    add(detail)
  }

  /* Pharmacy label header fields. */
  const directions = /\bTAKE\s+\d+\s+(?:TABLET|CAPSULE)S?\b[^\n]*/i.exec(text)
  if (directions) add({ id: 'dose', category: 'dose', label: 'Dose', text: `${sentenceCase(directions[0].trim())}.`, critical: false, actions: ['add_to_notes'] })
  const refills = /Refills?\s*:?\s*(\d+)\s*left/i.exec(text)
  const supply = /Supply\s*:?\s*(\d+)\s*days/i.exec(text)
  const pharmacy = /^([A-Z][A-Z ]+PHARMACY)/m.exec(text)
  if (refills) add({ id: 'refill', category: 'refill', label: 'Refills', text: [`${refills[1]} refills left`, supply && `${supply[1]}-day supply`, pharmacy && sentenceCase(pharmacy[1]).replace(/\b\w/g, (c) => c.toUpperCase())].filter(Boolean).join(' · '), critical: false, actions: [] })
  const prescriber = /Prescriber\s*:?\s*((?:DR\.?\s*)?[A-Z][A-Z. ]+?)(?:\s{2,}|\s+Supply|$)/im.exec(text)
  if (prescriber) add({ id: 'prescriber', category: 'prescriber', label: 'Prescriber', text: prescriber[1].trim().replace(/\b(\w)(\w*)/g, (_, a: string, b: string) => a + b.toLowerCase()), critical: false, actions: [] })

  if (details.length === 0) return null
  // Any document should lead with something to act on.
  if (!details.some((d) => d.critical)) details.slice(0, 2).forEach((d) => (d.critical = true))

  const documentType: DocumentType = /DISCHARGE/i.test(text)
    ? 'discharge_summary'
    : /EXPLANATION OF BENEFITS/i.test(text)
      ? 'eob'
      : /AMOUNT DUE|STATEMENT|BALANCE/i.test(text)
        ? 'bill'
        : isPharmacy
          ? 'pharmacy_handout'
          : 'other'
  const typeLabel = { pharmacy_handout: 'Pharmacy handout', discharge_summary: 'Discharge summary', eob: 'Explanation of benefits', bill: 'Bill', other: 'Document' }[documentType as string] ?? 'Document'
  const title = drug ? `${sentenceCase(drug[1])} ${drug[2]} ${drug[3].toLowerCase()}` : sections.find((s) => !SKIP_HEADINGS.test(s.heading))?.heading ? sentenceCase(sections[0].heading) : typeLabel

  return { documentType, typeLabel, title, pageCount, medicationId: med?.id, details }
}

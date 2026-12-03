/**
 * POST /api/extract — reads one document photo (or PDF) with Claude and
 * returns the details the Review screen shows.
 *
 * Privacy (see README → HIPAA and privacy):
 * - The image lives only in this request's memory. Nothing is written to
 *   disk, a database or a log, so it is gone when the response is sent.
 * - Anthropic's commercial API terms don't train models on API inputs,
 *   which keeps the "Never used to train AI" promise on the privacy screen.
 * - Synthetic documents only: this is not a HIPAA-covered deployment.
 *
 * Needs ANTHROPIC_API_KEY in Vercel → Settings → Environment Variables.
 * Without it the endpoint answers 503 and the app falls back to demo mode.
 */
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'

const MAX_BASE64_CHARS = 4_000_000 // Vercel caps request bodies at 4.5 MB.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
type ImageType = (typeof IMAGE_TYPES)[number]

/* What Claude must return. Mirrors ExtractedDetail / ExtractionResult in src/api/contract.ts. */
const Detail = z.object({
  category: z.enum(['how_to_take', 'warning_sign', 'avoid', 'dose', 'refill', 'prescriber', 'side_effects', 'storage', 'cost', 'next_step', 'other']),
  label: z.string().describe('Short chip label, 1-3 words, e.g. "How to take", "Warning sign", "Avoid", "Amount due".'),
  text: z.string().describe('One or two plain-language sentences a busy caregiver understands. Faithful to the document; no advice it does not give.'),
  sourcePage: z.number().int().describe('1-based page of the document this came from.'),
  critical: z.boolean().describe('True for the 2-4 details a caregiver must act on or must not miss. Everything else false.'),
  actions: z.array(z.enum(['add_to_notes', 'add_reminder', 'update_reminder'])),
  pinAs: z.array(z.string()).describe('Very short rule versions (under 60 characters) to pin on the medication card. Empty if not a rule.'),
  reminderUpdate: z
    .object({ reminderId: z.enum(['r-levo', 'r-apix-am', 'r-apix-pm', 'r-calcium']), newNote: z.string().describe('Under 50 characters.') })
    .nullable()
    .describe('Only when this detail changes how an existing reminder should read. Requires "update_reminder" in actions.'),
  reminderDraft: z
    .object({ time: z.string().describe('e.g. "11:00 AM" or "Mon, Oct 19"'), title: z.string(), note: z.string() })
    .nullable()
    .describe('Only when the document implies a new reminder. Requires "add_reminder" in actions.'),
})

const Extraction = z.object({
  readable: z.boolean().describe('False if the image is not a health, insurance or billing document, or is too blurry to read.'),
  documentType: z.enum(['pharmacy_handout', 'prescription', 'discharge_summary', 'bill', 'eob', 'referral', 'visit_summary', 'insurance_card', 'other']),
  typeLabel: z.string().describe('Chip text, e.g. "Pharmacy handout", "Hospital bill".'),
  title: z.string().describe('Short title, e.g. the medication and strength, or "Riverside Hospital bill".'),
  pageCount: z.number().int(),
  medicationId: z.enum(['m-levo', 'm-apix', 'm-calcium']).nullable().describe("Which of Elena's existing medications this document is about, if any."),
  details: z.array(Detail),
})

const SYSTEM = `You read health paperwork for CareCircle, an app that helps family caregivers.
The caregiver is Ana. She photographed a document for her mother, Elena (age 78). All documents in this demo are synthetic.

Elena's current medications (use these ids for medicationId):
- m-levo: Levothyroxine 50 mcg, every day 7:00 AM
- m-apix: Apixaban 2.5 mg, 8:00 AM and 8:00 PM
- m-calcium: Calcium 600 mg, 11:00 AM

Elena's existing reminders (use these ids for reminderUpdate):
- r-levo: 7:00 AM Levothyroxine 50 mcg, note "Take with water"
- r-apix-am: 8:00 AM Apixaban 2.5 mg, note "With breakfast"
- r-apix-pm: 8:00 PM Apixaban 2.5 mg, note "With dinner"
- r-calcium: 11:00 AM Calcium 600 mg, note "4 hrs after thyroid pill"

Extract what the document says, in plain language, ordered by importance.
- Mark 2-4 details critical: how to take it, warning signs that need a call to the doctor, things to avoid or space apart, amounts due and deadlines, next steps.
- Put the rest (dose, refills, prescriber, side effects, storage, missed dose) as non-critical, 3-7 of them.
- Critical details usually offer "add_to_notes". Offer "update_reminder" when the document changes how an existing reminder should read (for example timing rules for the 7:00 AM thyroid pill). Offer "add_reminder" with a reminderDraft when it implies a new time-based task.
- Only state what the page says. Never invent doses, dates or amounts. If something is unclear, say so in the text.
- If the image is not a readable health, insurance or billing document, set readable to false and return an empty details list.`

type Body = { data?: unknown; mediaType?: unknown }

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'not_configured' })

  let body: Body
  try {
    body = (await request.json()) as Body
  } catch {
    return json(400, { error: 'bad_json' })
  }
  const { data, mediaType } = body
  const isPdf = mediaType === 'application/pdf'
  if (typeof data !== 'string' || !data || (!isPdf && !IMAGE_TYPES.includes(mediaType as ImageType))) return json(400, { error: 'bad_input' })
  if (data.length > MAX_BASE64_CHARS) return json(413, { error: 'too_large' })

  const source: Anthropic.Beta.BetaContentBlockParam = isPdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
    : { type: 'image', source: { type: 'base64', media_type: mediaType as ImageType, data } }

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      // Low effort keeps a scan around 10 seconds on stage; reading one page doesn't need more.
      output_config: { effort: 'low', format: betaZodOutputFormat(Extraction) },
      // If a safety classifier declines the request, the API retries on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: [source, { type: 'text', text: 'Read this document for Elena.' }] }],
    })

    if (response.stop_reason === 'refusal' || !response.parsed_output) return json(422, { error: 'unreadable' })
    const out = response.parsed_output
    if (!out.readable || out.details.length === 0) return json(422, { error: 'unreadable' })

    return json(200, {
      documentType: out.documentType,
      typeLabel: out.typeLabel,
      title: out.title,
      pageCount: Math.max(1, out.pageCount),
      medicationId: out.medicationId ?? undefined,
      details: out.details.map((d, i) => ({
        id: `d${i + 1}`,
        category: d.category,
        label: d.label,
        text: d.text,
        sourcePage: Math.max(1, d.sourcePage),
        critical: d.critical,
        // Keep buttons consistent with the data behind them.
        actions: d.actions.filter((a) => (a === 'update_reminder' ? !!d.reminderUpdate : a === 'add_reminder' ? !!d.reminderDraft : true)),
        pinAs: d.pinAs.length ? d.pinAs : undefined,
        reminderUpdate: d.reminderUpdate ?? undefined,
        reminderDraft: d.reminderDraft ?? undefined,
      })),
    })
  } catch (error) {
    // Log only the error class and status, never document content.
    const status = error instanceof Anthropic.APIError ? error.status : undefined
    console.error('extract failed', error instanceof Error ? error.name : 'unknown', status ?? '')
    if (error instanceof Anthropic.RateLimitError) return json(429, { error: 'busy' })
    return json(502, { error: 'upstream' })
  }
}

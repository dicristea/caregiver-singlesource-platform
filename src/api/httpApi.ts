/**
 * The CareCircle backend for Demo Day: everything runs on the phone.
 *
 * - extractDocument: a real photo is read on the device with open-source OCR
 *   (Tesseract.js, src/lib/ocr.ts) and turned into details by rules
 *   (src/lib/parseDocument.ts). The photo is never uploaded anywhere.
 *   The bundled sample stays on the instant mock.
 * - Everything else is stored on the device (see mockApi), which is enough
 *   for a single-phone demo.
 *
 * If a photo can't be read, the app shows the sample details and says why.
 */
import type { CareCircleApi, ExtractionResult } from './contract'
import { mockApi, sampleExtraction } from './mockApi'
import { recognize } from '../lib/ocr'
import { parseDocument } from '../lib/parseDocument'
import { sendReminderToThisPhone } from '../lib/push'

const MAX_SIDE = 2000 // px. Enough detail for print; keeps OCR around 2–4 s on a phone.
const MIN_CONFIDENCE = 45 // Tesseract mean confidence (0–100) below which we treat the photo as unreadable.

/**
 * Prepare a photo for OCR: auto-rotate (EXIF), downscale, and convert to
 * high-contrast grayscale. Grayscale lifted Tesseract's confidence on a real
 * phone photo of a discharge sheet from 84% to 90%.
 */
async function prepare(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const px = image.data
  for (let i = 0; i < px.length; i += 4) {
    const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
    const v = Math.max(0, Math.min(255, (y - 128) * 1.2 + 128)) // gentle contrast boost
    px[i] = px[i + 1] = px[i + 2] = v
  }
  ctx.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.92))
}

export const httpApi: CareCircleApi = {
  ...mockApi,

  remindNow: ({ title, body, delaySeconds }) => sendReminderToThisPhone(title, body, delaySeconds),

  async extractDocument(req) {
    const files = req.files ?? []
    if (!files.length) return mockApi.extractDocument(req)

    const fallback = (fallbackReason: NonNullable<ExtractionResult['fallbackReason']>): ExtractionResult => ({
      ...sampleExtraction(req.personId, !req.keepPhoto),
      fallbackReason,
    })

    let parsed
    try {
      const pages: string[][] = []
      for (const file of files) {
        const { lines, confidence } = await recognize(await prepare(file))
        // Skip an unreadable page rather than failing the whole document.
        if (confidence >= MIN_CONFIDENCE) pages.push(lines)
      }
      if (!pages.length) return fallback('unreadable')
      parsed = parseDocument(pages)
    } catch {
      return fallback('unavailable')
    }
    if (!parsed) return fallback('unreadable')

    return {
      ...parsed,
      documentId: `doc-${Date.now()}`,
      personId: req.personId,
      // The photo never left the phone; the app drops its copy unless keepPhoto.
      photoDeleted: !req.keepPhoto,
      source: 'ocr',
    }
  },
}

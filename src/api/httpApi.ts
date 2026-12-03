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

const MAX_SIDE = 2000 // px. Enough detail for print; keeps OCR around 2–4 s on a phone.
const MIN_CONFIDENCE = 45 // Tesseract mean confidence (0–100) below which we treat the photo as unreadable.

/** Downscale and auto-rotate a photo (EXIF) before OCR. */
async function prepare(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.92))
}

export const httpApi: CareCircleApi = {
  ...mockApi,

  async extractDocument(req) {
    if (!req.file) return mockApi.extractDocument(req)

    const fallback = (fallbackReason: NonNullable<ExtractionResult['fallbackReason']>): ExtractionResult => ({
      ...sampleExtraction(req.personId, !req.keepPhoto),
      fallbackReason,
    })

    let parsed
    try {
      const { lines, confidence } = await recognize(await prepare(req.file))
      if (confidence < MIN_CONFIDENCE) return fallback('unreadable')
      parsed = parseDocument(lines)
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

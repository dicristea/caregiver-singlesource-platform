/**
 * The real CareCircle backend for Demo Day.
 *
 * - extractDocument: real photos go to /api/extract (a Vercel Function that
 *   asks Claude to read the page). The bundled sample stays on the instant
 *   mock so "Try a sample document" never waits on the network.
 * - Everything else still runs in the browser (see mockApi): the app's state
 *   is saved on the device, which is enough for a single-phone demo.
 *
 * If the function is missing (local `npm run dev`), not configured, or fails,
 * the app falls back to the sample details and says so on the Review screen.
 */
import type { CareCircleApi, ExtractionResult } from './contract'
import { mockApi, sampleExtraction } from './mockApi'

const MAX_SIDE = 1800 // px. Plenty for reading print, and keeps uploads well under Vercel's 4.5 MB body limit.
const TIMEOUT_MS = 45_000

/** Downscale a photo to a JPEG and return its base64 body. PDFs pass through. */
async function encode(file: Blob): Promise<{ data: string; mediaType: string }> {
  if (file.type === 'application/pdf') return { data: await toBase64(file), mediaType: 'application/pdf' }
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.85))
  return { data: await toBase64(jpeg), mediaType: 'image/jpeg' }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

type Extracted = Pick<ExtractionResult, 'documentType' | 'typeLabel' | 'title' | 'pageCount' | 'medicationId' | 'details'>

export const httpApi: CareCircleApi = {
  ...mockApi,

  async extractDocument(req) {
    if (!req.file) return mockApi.extractDocument(req)

    const fallback = async (fallbackReason: NonNullable<ExtractionResult['fallbackReason']>): Promise<ExtractionResult> => ({
      ...sampleExtraction(req.personId, !req.keepPhoto),
      fallbackReason,
    })

    try {
      const body = await encode(req.file)
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (res.status === 503 || res.status === 404) return fallback('not_configured')
      if (res.status === 422) return fallback('unreadable')
      if (!res.ok) return fallback('unavailable')
      const out = (await res.json()) as Extracted
      return {
        ...out,
        documentId: `doc-${Date.now()}`,
        personId: req.personId,
        // The server never stores the image; the app drops its copy unless keepPhoto.
        photoDeleted: !req.keepPhoto,
        source: 'ai',
      }
    } catch {
      return fallback('unavailable')
    }
  },
}

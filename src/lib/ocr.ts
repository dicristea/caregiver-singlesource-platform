/**
 * On-device OCR with Tesseract.js (open source, Apache 2.0).
 * The engine and English model are served from this app (public/tesseract),
 * and recognition runs in a Web Worker on the phone. The photo is never uploaded.
 */
import type { Worker } from 'tesseract.js'

let worker: Promise<Worker> | null = null

function getWorker(): Promise<Worker> {
  worker ??= import('tesseract.js')
    .then(({ createWorker }) =>
      createWorker('eng', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract',
        langPath: '/tesseract',
        gzip: true,
      }),
    )
    .catch((error: unknown) => {
      worker = null // allow a retry
      throw error
    })
  return worker
}

/** Start loading the engine early (e.g. when the scanner opens) so the scan itself is fast. */
export function warmUpOcr() {
  void getWorker().catch(() => undefined)
}

/** Read the text on a photo. Returns lines and Tesseract's mean confidence (0–100). */
export async function recognize(image: Blob): Promise<{ lines: string[]; confidence: number }> {
  const w = await getWorker()
  // rotateAuto straightens a tilted photo first; a few degrees of tilt otherwise garbles whole lines.
  const { data } = await w.recognize(image, { rotateAuto: true })
  const lines = data.text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  return { lines, confidence: data.confidence }
}

// Copies the open-source Tesseract OCR engine into public/tesseract so the app
// serves it from its own Vercel deployment (no CDN, no server, no API key).
// Runs before `dev` and `build`. The folder is git-ignored.
import { copyFileSync, mkdirSync } from 'node:fs'

const out = 'public/tesseract'
mkdirSync(out, { recursive: true })
const files = {
  'node_modules/tesseract.js/dist/worker.min.js': 'worker.min.js',
  // The browser picks one: SIMD on modern phones, plain as a fallback.
  'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'tesseract-core-simd-lstm.wasm.js',
  'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js': 'tesseract-core-lstm.wasm.js',
  // English model (integer "best" LSTM, about 3 MB).
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'eng.traineddata.gz',
}
for (const [from, to] of Object.entries(files)) copyFileSync(from, `${out}/${to}`)
console.log(`Tesseract assets copied to ${out}`)

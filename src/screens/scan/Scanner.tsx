import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Camera, Check, Image as ImageIcon, Lock, Sparkles, X, Zap } from 'lucide-react'
import { Page } from '../../components/layout/layout'
import { api } from '../../api'
import { useStore } from '../../state/AppStore'
import { warmUpOcr } from '../../lib/ocr'
import './scanner.css'

const SAMPLE_DOC = { id: 'sample-levothyroxine', src: '/sample/levothyroxine-handout.png' }

type Phase = 'aiming' | 'reading'

const MAX_PAGES = 6

/**
 * B3 — Scanner. Each shutter tap opens the phone's own camera for one page
 * (autofocus, macro lens, full resolution: an in-browser video stream is low
 * resolution and can't focus up close). Done reads all pages on the phone.
 * "sample" mode shows the bundled handout instead.
 */
export function Scanner() {
  const [params] = useSearchParams()
  const sample = params.get('mode') === 'sample'
  const navigate = useNavigate()
  const { privacy, startReview, track } = useStore()
  const captureInput = useRef<HTMLInputElement>(null)
  const libraryInput = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState<Phase>('aiming')
  const [preview, setPreview] = useState<string | null>(null)
  const [pages, setPages] = useState<Blob[]>([])
  const [scanError, setScanError] = useState(false)

  // Privacy default: drop our copy of the photo when it is replaced or the scanner closes.
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview)
  }, [preview])

  // Load the on-device OCR engine while the user lines up the page.
  useEffect(() => {
    if (!sample) warmUpOcr()
  }, [sample])

  const extract = async (files?: Blob[]) => {
    setPhase('reading')
    setScanError(false)
    track('document_captured', { real: !sample, keepPhoto: privacy.keepPhoto })
    try {
      const result = await api.extractDocument({ personId: 'elena', files, sampleId: sample ? SAMPLE_DOC.id : undefined, keepPhoto: privacy.keepPhoto })
      setPages([]) // drop our copies of the photos
      startReview(result, !sample)
      navigate('/scan/review', { replace: true })
    } catch {
      setPreview(null)
      setPages([])
      setPhase('aiming')
      setScanError(true)
    }
  }

  /** Keep captured pages and show the last one. */
  const addPages = (blobs: Blob[]) => {
    const last = blobs[blobs.length - 1]
    if (!last) return
    setScanError(false)
    setPages((p) => [...p, ...blobs].slice(0, MAX_PAGES))
    // One preview URL at a time; the effect above revokes it when it's replaced.
    setPreview(URL.createObjectURL(last))
  }

  const shutter = () => {
    if (sample) return void extract()
    if (pages.length < MAX_PAGES) captureInput.current?.click()
  }

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_PAGES - pages.length)
    // Clear the input so picking the same photo again still fires onChange.
    e.target.value = ''
    addPages(files)
  }

  const done = () => {
    if (sample) return void extract()
    if (pages.length) void extract(pages)
  }

  const n = pages.length
  const status = sample ? 'Sample handout ready' : n === 0 ? 'Tap the shutter to photograph page 1' : `${n} ${n === 1 ? 'page' : 'pages'} captured · add the next or tap Done`

  const chipText = [privacy.sharedWithLuca ? 'Only you and Luca' : 'Only you', privacy.keepPhoto ? 'photo kept' : 'photo deleted after review'].join(' · ')

  return (
    <Page tabs={false} dark>
      <div className="scanner">
        <div className="scanner__feed">
          {sample && <img className="scanner__sample" src={SAMPLE_DOC.src} alt="Sample pharmacy handout for Levothyroxine 50 mcg" />}
          {!sample && preview && <img className="scanner__sample" src={preview} alt={`Captured page ${n}`} />}
          {!sample && !preview && (
            <div className="scanner__placeholder">
              <span>Tap the shutter to open the camera. Fit the whole page in the photo, in good light.</span>
            </div>
          )}
          <svg className="scanner__brackets" width="280" height="360" viewBox="0 0 280 360" fill="none" aria-hidden>
            <path d="M2 42V2h40M238 2h40v40M278 318v40h-40M42 358H2v-40" stroke="var(--mint-ink)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <div className="scanner__top">
          <div className="scanner__bar">
            <button type="button" className="scanner__round" aria-label="Close scanner" disabled={phase === 'reading'} onClick={() => navigate(-1)}>
              <X size={18} strokeWidth={2.2} />
            </button>
            <span className="scanner__title">Scanning for Elena</span>
            <span className="scanner__round" aria-hidden>
              <Zap size={17} strokeWidth={2} />
            </span>
          </div>
          <span className="scanner__pill">One photo per page</span>
        </div>

        {scanError ? (
          <span className="scanner__found" role="alert">Couldn’t read those pages. Try again in good light.</span>
        ) : phase === 'aiming' ? (
          <span className={`scanner__found${n || sample ? '' : ' scanner__found--hint'}`} role="status">
            {n || sample ? <Check size={14} strokeWidth={2.6} /> : <Camera size={14} strokeWidth={2.4} />}
            {status}
          </span>
        ) : (
          <span className="scanner__found scanner__found--reading" role="status">
            <Sparkles size={14} strokeWidth={2.4} />
            {n > 1 ? `Reading ${n} pages on this phone…` : 'Reading the page on this phone…'}
          </span>
        )}

        <span className="scanner__privacy">
          <Lock size={14} strokeWidth={2.2} />
          {chipText}
        </span>

        <div className="scanner__controls">
          <button type="button" className="scanner__round scanner__round--lg" aria-label="Add pages from photos" onClick={() => libraryInput.current?.click()} disabled={sample || phase === 'reading' || n >= MAX_PAGES}>
            <ImageIcon size={22} strokeWidth={2} />
          </button>
          <button type="button" className="scanner__shutter" aria-label={sample ? 'Scan the sample document' : `Photograph page ${n + 1}`} onClick={shutter} disabled={phase === 'reading' || n >= MAX_PAGES}>
            <span />
          </button>
          <button type="button" className={`scanner__done${n || sample ? ' scanner__done--on' : ''}`} onClick={done} disabled={phase === 'reading' || (!n && !sample)}>
            Done{n ? <span className="scanner__count">{n}</span> : null}
          </button>
        </div>

        <input ref={captureInput} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={libraryInput} type="file" accept="image/*" multiple hidden onChange={onFile} />
      </div>
    </Page>
  )
}

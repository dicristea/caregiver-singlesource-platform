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
 * B3 — Scanner. "real" uses the live camera (or photo picker) and captures one
 * page per shutter tap; Done reads them all. "sample" shows the bundled handout.
 */
export function Scanner() {
  const [params] = useSearchParams()
  const sample = params.get('mode') === 'sample'
  const navigate = useNavigate()
  const { privacy, startReview, track } = useStore()
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const captureInput = useRef<HTMLInputElement>(null)
  const libraryInput = useRef<HTMLInputElement>(null)
  const [camera, setCamera] = useState<'starting' | 'live' | 'unavailable'>(() => (sample || !navigator.mediaDevices ? 'unavailable' : 'starting'))
  const [phase, setPhase] = useState<Phase>('aiming')
  const [frozen, setFrozen] = useState<string | null>(null)
  const [pages, setPages] = useState<Blob[]>([])
  const [scanError, setScanError] = useState(false)
  const flashTimer = useRef<number | undefined>(undefined)

  // Privacy default: drop our copy of the photo when it is replaced or the scanner closes.
  useEffect(() => {
    if (frozen) return () => URL.revokeObjectURL(frozen)
  }, [frozen])
  useEffect(() => () => window.clearTimeout(flashTimer.current), [])

  // Load the on-device OCR engine while the user lines up the page.
  useEffect(() => {
    if (!sample) warmUpOcr()
  }, [sample])

  // Start the rear camera for real documents.
  useEffect(() => {
    if (sample || !navigator.mediaDevices) return
    let cancelled = false
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((stream) => {
        if (cancelled) return stream.getTracks().forEach((t) => t.stop())
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          void videoRef.current.play()
        }
        setCamera('live')
      })
      .catch(() => setCamera('unavailable'))
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [sample])

  const extract = async (files?: Blob[]) => {
    setPhase('reading')
    setScanError(false)
    track('document_captured', { real: !sample, keepPhoto: privacy.keepPhoto })
    try {
      const result = await api.extractDocument({ personId: 'elena', files, sampleId: sample ? SAMPLE_DOC.id : undefined, keepPhoto: privacy.keepPhoto })
      streamRef.current?.getTracks().forEach((t) => t.stop())
      setPages([]) // drop our copies of the photos
      startReview(result, !sample)
      navigate('/scan/review', { replace: true })
    } catch {
      setFrozen(null)
      setPages([])
      setPhase('aiming')
      setScanError(true)
    }
  }

  /** Keep captured pages and flash the last one briefly, then go back to the live camera for the next. */
  const addPages = (blobs: Blob[]) => {
    const last = blobs[blobs.length - 1]
    if (!last) return
    setScanError(false)
    setPages((p) => [...p, ...blobs].slice(0, MAX_PAGES))
    // One preview URL at a time; the effect above revokes it when it's replaced.
    setFrozen(URL.createObjectURL(last))
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFrozen(null), camera === 'live' ? 700 : 100000)
  }

  const shutter = () => {
    if (sample) return void extract()
    if (pages.length >= MAX_PAGES) return
    const video = videoRef.current
    if (camera === 'live' && video && video.videoWidth) {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext('2d')?.drawImage(video, 0, 0)
      canvas.toBlob((blob) => blob && addPages([blob]), 'image/jpeg', 0.92)
    } else captureInput.current?.click()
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
  const status = sample
    ? 'Sample handout ready'
    : n === 0
      ? camera === 'live'
        ? 'Line up page 1, then tap the shutter'
        : 'Tap the shutter to photograph page 1'
      : `${n} ${n === 1 ? 'page' : 'pages'} captured · add the next or tap Done`

  const chipText = [privacy.sharedWithLuca ? 'Only you and Luca' : 'Only you', privacy.keepPhoto ? 'photo kept' : 'photo deleted after review'].join(' · ')

  return (
    <Page tabs={false} dark>
      <div className="scanner">
        <div className="scanner__feed">
          {sample && <img className="scanner__sample" src={SAMPLE_DOC.src} alt="Sample pharmacy handout for Levothyroxine 50 mcg" />}
          {!sample && <video ref={videoRef} className="scanner__video" playsInline muted autoPlay style={{ opacity: camera === 'live' && !frozen ? 1 : 0 }} />}
          {frozen && <img className="scanner__frozen" src={frozen} alt={`Captured page ${n}`} />}
          {!sample && camera !== 'live' && !frozen && (
            <div className="scanner__placeholder">
              <span>{camera === 'starting' ? 'Starting camera…' : 'Tap the shutter to take a photo of the page'}</span>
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
          <span className="scanner__pill">Fit the whole page inside the frame</span>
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

/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, typeLabelInSentence } from '../api'
import { sampleExtraction } from '../api/mockApi'
import type { EventName, ExtractionResult, NotificationPrefs, PrivacySettings, ReminderStatus } from '../api'
import { seedDocuments, seedMedications, seedReminders } from '../data/demo'
import type { DocKind, DocRecord, Medication, Reminder } from '../data/types'

/* ── State shape ─────────────────────────────────────────────────────── */

export interface ReviewSession {
  result: ExtractionResult
  kept: string[]
  edits: Record<string, string>
  reminderUpdated: boolean
  addedReminders: string[]
  real: boolean
}

interface PersistedState {
  reminders: Reminder[]
  medications: Medication[]
  documents: DocRecord[]
  privacy: PrivacySettings
  notif: NotificationPrefs
  review: ReviewSession | null
  /** The latest scan that hasn't been saved yet (Today's "new details to review" card). Seeded with Elena's handout. */
  pendingReview: ExtractionResult | null
}

export interface Toast {
  text: string
  actionLabel?: string
  onAction?: () => void
}
export interface PushPreview {
  title: string
  body: string
}

const STORAGE_KEY = 'cc-state-v1'

/** Documents-list icon for a document Claude read. */
function docKind(type: ExtractionResult['documentType']): DocKind {
  const kinds: Partial<Record<ExtractionResult['documentType'], DocKind>> = { bill: 'Bill', eob: 'EOB', visit_summary: 'Visit', insurance_card: 'Card', discharge_summary: 'Dc' }
  return kinds[type] ?? 'Rx'
}

const initialState = (): PersistedState => ({
  reminders: seedReminders,
  medications: seedMedications,
  documents: seedDocuments,
  privacy: { configured: false, sharedWithLuca: true, sharedWithFutureInvitees: false, keepPhoto: false },
  notif: { push: true, text: false, email: false, inApp: true },
  review: null,
  pendingReview: sampleExtraction('elena', true),
})

function load(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Partial<PersistedState>
      const base = initialState()
      if (!('pendingReview' in saved)) {
        const levoPending = saved.medications?.find((m) => m.id === 'm-levo')?.tags.some((t) => t.to?.startsWith('/scan'))
        if (!levoPending) base.pendingReview = null
      }
      return { ...base, ...saved }
    }
  } catch {
    /* ignore */
  }
  return initialState()
}

/* ── Context ─────────────────────────────────────────────────────────── */

interface Store extends PersistedState {
  toast: Toast | null
  push: PushPreview | null
  addOpen: boolean
  setAddOpen: (open: boolean) => void
  showToast: (t: Toast) => void
  showPush: (p: PushPreview) => void
  track: (name: EventName, props?: Record<string, string | number | boolean>) => void

  setReminderStatus: (id: string, status: ReminderStatus) => void
  toggleReminderDone: (id: string) => void
  setReminderEnabled: (id: string, enabled: boolean) => void
  savePrivacy: (p: PrivacySettings) => Promise<boolean>
  saveNotif: (n: NotificationPrefs) => Promise<void>

  startReview: (result: ExtractionResult, real: boolean) => void
  /** Reopens the latest unsaved scan (Today's "new details to review" card). */
  reviewPendingHandout: (which: 'latest' | 'levo') => void
  toggleKeep: (detailId: string) => void
  editDetail: (detailId: string, text: string) => void
  applyReminderUpdate: (detailId: string, escalateToLuca: boolean) => Promise<void>
  addDraftReminder: (detailId: string) => void
  /** Saves the review. Returns what was saved (null if it failed), so the UI can say so and route correctly. */
  finishReview: () => Promise<{ remindersAdded: number; toMeds: boolean } | null>
  cancelReview: () => void
  resetDemo: () => void
}

const Ctx = createContext<Store | null>(null)

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(load)
  const [toast, setToast] = useState<Toast | null>(null)
  const [push, setPush] = useState<PushPreview | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const toastTimer = useRef<number | undefined>(undefined)
  const pushTimer = useRef<number | undefined>(undefined)
  const opened = useRef(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      /* ignore */
    }
  }, [state])

  const showToast = useCallback((t: Toast) => {
    window.clearTimeout(toastTimer.current)
    setToast(t)
    toastTimer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  const showPush = useCallback((p: PushPreview) => {
    window.clearTimeout(pushTimer.current)
    setPush(p)
    pushTimer.current = window.setTimeout(() => setPush(null), 5000)
  }, [])

  const track = useCallback((name: EventName, props?: Record<string, string | number | boolean>) => {
    // Event logging must never break the app; drop failures quietly.
    void api.logEvent({ name, props, at: new Date().toISOString() }).catch(() => {
      console.warn('CareCircle could not record an experiment event.')
    })
  }, [])

  // app_opened is part of the contract's EventName; send it once per load.
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    track('app_opened')
  }, [track])

  const patch = useCallback((fn: (s: PersistedState) => Partial<PersistedState>) => setState((s) => ({ ...s, ...fn(s) })), [])

  const setReminderStatus = useCallback(
    (id: string, status: ReminderStatus) => {
      patch((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, status } : r)) }))
      void api.setReminderStatus(id, status)
      if (status === 'done') track('reminder_marked_done', { reminderId: id })
    },
    [patch, track],
  )

  const toggleReminderDone = useCallback(
    (id: string) => {
      const r = state.reminders.find((x) => x.id === id)
      if (!r) return
      setReminderStatus(id, r.status === 'done' ? 'due' : 'done')
    },
    [state.reminders, setReminderStatus],
  )

  const setReminderEnabled = useCallback(
    (id: string, enabled: boolean) => {
      patch((s) => ({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, enabled } : r)) }))
      void api.updateReminder({ reminderId: id, enabled })
    },
    [patch],
  )

  const savePrivacy = useCallback(
    async (p: PrivacySettings) => {
      try {
        await api.savePrivacySettings(p)
      } catch {
        showToast({ text: 'Couldn’t save privacy settings. Try again.' })
        return false
      }
      patch(() => ({ privacy: p }))
      track('privacy_saved', { sharedWithLuca: p.sharedWithLuca, sharedWithFutureInvitees: p.sharedWithFutureInvitees, keepPhoto: p.keepPhoto })
      return true
    },
    [patch, showToast, track],
  )

  const saveNotif = useCallback(
    async (n: NotificationPrefs) => {
      patch(() => ({ notif: n }))
      await api.saveNotificationPrefs(n)
    },
    [patch],
  )

  const startReview = useCallback(
    (result: ExtractionResult, real: boolean) => {
      patch(() => ({ review: { result, kept: [], edits: {}, reminderUpdated: false, addedReminders: [], real }, pendingReview: result }))
    },
    [patch],
  )

  const reviewPendingHandout = useCallback((which: 'latest' | 'levo') => {
    patch((s) => {
      if (s.review) return {}
      // 'levo': the tag on Elena's thyroid pill always opens that handout, even after a newer scan.
      const result = which === 'levo' ? (s.pendingReview?.medicationId === 'm-levo' ? s.pendingReview : sampleExtraction('elena', !s.privacy.keepPhoto)) : s.pendingReview
      return result ? { review: { result, kept: [], edits: {}, reminderUpdated: false, addedReminders: [], real: result.source === 'ocr' } } : {}
    })
  }, [patch])

  const toggleKeep = useCallback(
    (detailId: string) => {
      patch((s) => {
        if (!s.review) return {}
        const kept = s.review.kept.includes(detailId) ? s.review.kept.filter((k) => k !== detailId) : [...s.review.kept, detailId]
        return { review: { ...s.review, kept } }
      })
      track('detail_kept', { detailId })
    },
    [patch, track],
  )

  const editDetail = useCallback(
    (detailId: string, text: string) => {
      patch((s) => (s.review ? { review: { ...s.review, edits: { ...s.review.edits, [detailId]: text } } } : {}))
      track('detail_edited', { detailId })
    },
    [patch, track],
  )

  const applyReminderUpdate = useCallback(
    async (detailId: string, escalateToLuca: boolean) => {
      const d = state.review?.result.details.find((x) => x.id === detailId)
      if (!d?.reminderUpdate) return
      const { reminderId, newNote } = d.reminderUpdate
      patch((s) => ({
        reminders: s.reminders.map((r) => (r.id === reminderId ? { ...r, note: newNote, escalateToLuca } : r)),
        review: s.review ? { ...s.review, reminderUpdated: true } : null,
      }))
      await api.updateReminder({ reminderId, note: newNote, escalateToLuca })
      track('reminder_updated', { reminderId })
    },
    [state.review, patch, track],
  )

  const addDraftReminder = useCallback(
    (detailId: string) => {
      patch((s) => (s.review && !s.review.addedReminders.includes(detailId) ? { review: { ...s.review, addedReminders: [...s.review.addedReminders, detailId] } } : {}))
    },
    [patch],
  )

  const finishReview = useCallback(async () => {
    const review = state.review
    if (!review) return null
    const { result, kept, edits } = review
    try {
      await api.saveReview({ documentId: result.documentId, personId: result.personId, keptDetailIds: kept, edits })
    } catch {
      showToast({ text: 'Couldn’t save your review. Try again.' })
      return null
    }
    const keptDetails = result.details.filter((d) => kept.includes(d.id))
    const newRules = keptDetails.flatMap((d) => (edits[d.id] ? [edits[d.id]] : (d.pinAs ?? [])))
    // Reminders the caregiver added from this document ("Add reminder").
    const newReminders: Reminder[] = result.details
      .filter((d) => d.reminderDraft && review.addedReminders.includes(d.id))
      .map((d) => {
        const draft = d.reminderDraft!
        const at = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(draft.time)
        const minutes = at ? ((Number(at[1]) % 12) + (at[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(at[2]) : 0
        return { id: `r-${result.documentId}-${d.id}`, personId: result.personId, time: draft.time, minutes, title: draft.title, note: draft.note, status: 'due', group: at ? 'daily' : 'visit', enabled: true, onToday: !!at } satisfies Reminder
      })
      // Skip a reminder that already exists (same person, title and time), e.g. the seeded 11 AM calcium.
      .filter((r) => !state.reminders.some((x) => x.personId === r.personId && x.title === r.title && x.time === r.time))
    // A medication the document introduces (e.g. a new prescription from an ER visit).
    const medRules = keptDetails.filter((d) => /^(meds|how|avoid|warn)\d*$/.test(d.id)).flatMap((d) => (edits[d.id] ? [edits[d.id]] : (d.pinAs ?? [])))
    const newMed: Medication | null =
      // Either button on the medication card is enough: its pinned rules, or a reminder for it.
      !result.medicationId && result.medicationName && (medRules.length || result.details.some((d) => /^meds\d*$/.test(d.id) && review.addedReminders.includes(d.id)))
        ? { id: `m-${result.medicationName.toLowerCase()}`, personId: result.personId, name: result.medicationName, purpose: `New · from ${typeLabelInSentence(result.typeLabel)}`, rules: medRules, tags: [{ label: `From ${typeLabelInSentence(result.typeLabel)}`, tone: 'neutral', icon: 'image', to: '/people/elena/documents' }] }
        : null
    const outcome =
      [
        newRules.length ? `${newRules.length} rule${newRules.length === 1 ? '' : 's'} pinned` : keptDetails.length ? `${keptDetails.length} detail${keptDetails.length === 1 ? '' : 's'} kept` : null,
        review.reminderUpdated ? 'reminder updated' : null,
        newReminders.length ? `${newReminders.length} reminder${newReminders.length === 1 ? '' : 's'} added` : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'Saved for reference'
    const doc: DocRecord = {
      id: result.documentId,
      personId: result.personId,
      kind: result.source === 'ocr' ? docKind(result.documentType) : 'Rx',
      title: result.source === 'ocr' ? result.title : 'Levothyroxine handout',
      meta: result.source === 'ocr' ? `${result.typeLabel} · today · by Ana` : 'Prescription · Oct 13 · by Ana',
      outcome,
      outcomeTone: 'green',
      month: 'OCTOBER',
      to: result.medicationId || newMed ? '/people/elena/meds' : '/people/elena/documents',
    }
    patch((s) => ({
      documents: [doc, ...s.documents.filter((x) => x.title !== doc.title)],
      reminders: [...s.reminders, ...newReminders],
      medications: [...s.medications.filter((m) => m.id !== newMed?.id), ...(newMed ? [newMed] : [])].map((m) =>
        m.id === result.medicationId
          ? {
              ...m,
              rules: Array.from(new Set([...m.rules, ...newRules])),
              tags: [...m.tags.filter((t) => !t.to?.startsWith('/scan')), ...(m.tags.some((t) => t.icon === 'image') ? [] : [{ label: 'From pharmacy handout', tone: 'neutral' as const, icon: 'image' as const, to: '/people/elena/documents' }])],
            }
          : m,
      ),
      review: null,
      pendingReview: s.pendingReview?.documentId === result.documentId ? null : s.pendingReview,
    }))
    return { remindersAdded: newReminders.length, toMeds: !!(result.medicationId || newMed) }
  }, [state.review, state.reminders, patch, showToast])

  const cancelReview = useCallback(() => patch(() => ({ review: null })), [patch])

  const resetDemo = useCallback(() => {
    setState(initialState())
    localStorage.removeItem(STORAGE_KEY)
  }, [])

  const value = useMemo<Store>(
    () => ({
      ...state,
      toast,
      push,
      addOpen,
      setAddOpen,
      showToast,
      showPush,
      track,
      setReminderStatus,
      toggleReminderDone,
      setReminderEnabled,
      savePrivacy,
      saveNotif,
      startReview,
      reviewPendingHandout,
      toggleKeep,
      editDetail,
      applyReminderUpdate,
      addDraftReminder,
      finishReview,
      cancelReview,
      resetDemo,
    }),
    [state, toast, push, addOpen, showToast, showPush, track, setReminderStatus, toggleReminderDone, setReminderEnabled, savePrivacy, saveNotif, startReview, reviewPendingHandout, toggleKeep, editDetail, applyReminderUpdate, addDraftReminder, finishReview, cancelReview, resetDemo],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside <AppStoreProvider>')
  return s
}

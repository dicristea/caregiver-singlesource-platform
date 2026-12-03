/** "Remind now" logic shared by Circle → Reminders and Elena → Reminders. */
import { useState } from 'react'
import { api } from '../api'
import { people } from '../data/demo'
import type { Reminder } from '../data/types'
import { canReceivePush } from '../lib/push'
import { useStore } from './AppStore'

/** Sends a reminder now (or after a delay, so you can lock the phone). `sending` is the id in flight. */
export function useRemindNow() {
  const { showToast, showPush } = useStore()
  const [sending, setSending] = useState<string | null>(null)

  const remindNow = async (r: Reminder, delaySeconds = 0) => {
    if (sending) return
    setSending(r.id)
    const title = `${people[r.personId].firstName} · ${r.title}`
    // Only promise a delayed lock-screen notification where real push can deliver it.
    const delay = canReceivePush() ? delaySeconds : 0
    if (delay) showToast({ text: `Sending in ${delay} seconds. Lock your phone.` })
    let res: Awaited<ReturnType<typeof api.remindNow>>
    try {
      res = await api.remindNow({ title, body: r.note, delaySeconds: delay })
    } catch {
      res = { via: 'preview' }
    } finally {
      setSending(null)
    }
    if (res.via === 'preview') {
      showPush({ title, body: r.note })
      if (res.note) window.setTimeout(() => showToast({ text: res.note! }), 600)
    } else if (!delay) showToast({ text: res.via === 'push' ? 'Reminder sent to this phone' : 'Reminder shown on this phone' })
  }

  return { remindNow, sending }
}

/** The newest reminder added from a scanned document, else the thyroid pill. */
export function featuredReminder(list: Reminder[]): Reminder | undefined {
  return [...list].reverse().find((r) => r.id.startsWith('r-doc-')) ?? list.find((r) => r.id === 'r-levo') ?? list[0]
}


/**
 * Real Web Push to this phone, through /api/push.
 *
 * iPhone: works only when CareCircle is opened from the Home Screen
 * (Share → Add to Home Screen, iOS 16.4+) and notifications are allowed.
 * If the server push can't be sent, the page shows the notification itself,
 * and failing that the in-app preview, so the button always does something.
 */
import { pushSupport, requestPushPermission, showSystemNotification } from './notify'

export type ReminderDelivery = { via: 'push' | 'local' | 'preview'; note?: string }

/** True when this browser can receive real Web Push (on iPhone: the Home Screen app). */
export function canReceivePush(): boolean {
  return pushSupport() !== 'unsupported' && 'serviceWorker' in navigator && 'PushManager' in window
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

/** serviceWorker.ready never settles when no worker is registered (e.g. `npm run dev`), so cap the wait. */
async function registration(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no_service_worker')), 4000)),
  ])
}

async function subscribe(fresh = false): Promise<PushSubscriptionJSON> {
  const reg = await registration()
  const existing = await reg.pushManager.getSubscription()
  if (existing && !fresh) return existing.toJSON()
  await existing?.unsubscribe()
  const res = await fetch('/api/push', { cache: 'no-store' })
  if (!res.ok) throw new Error('not_configured')
  const { publicKey } = (await res.json()) as { publicKey: string }
  return (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })).toJSON()
}

const post = (subscription: PushSubscriptionJSON, title: string, body: string, delaySeconds: number) =>
  fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription, title, body, delaySeconds }) })

export async function sendReminderToThisPhone(title: string, body: string, delaySeconds = 0): Promise<ReminderDelivery> {
  if (!canReceivePush()) return { via: 'preview', note: 'Add CareCircle to your Home Screen to get real notifications.' }
  // Called straight from the button tap, so iOS treats it as a user gesture.
  if ((await requestPushPermission()) !== 'granted') return { via: 'preview', note: 'Allow notifications for CareCircle to get real reminders.' }

  const fallback = async (): Promise<ReminderDelivery> => (await showSystemNotification(title, body)) ? { via: 'local' } : { via: 'preview' }

  let sub: PushSubscriptionJSON
  try {
    sub = await subscribe()
  } catch {
    return fallback() // no server push available: show it from the page now
  }
  try {
    let res = await post(sub, title, body, delaySeconds)
    if (res.status === 410) {
      // The phone dropped its old subscription: make a fresh one and retry once.
      res = await post(await subscribe(true), title, body, delaySeconds)
    }
    return res.ok ? { via: 'push' } : fallback()
  } catch {
    // A delayed request often drops when the phone locks, but the server still sends the push.
    // Don't show a second, duplicate notification in that case.
    return delaySeconds ? { via: 'push' } : fallback()
  }
}

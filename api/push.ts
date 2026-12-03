/**
 * /api/push — sends a real Web Push notification to the caller's own phone.
 *
 * GET  → { publicKey } so the app can subscribe (503 if not configured).
 * POST { subscription, title, body, delaySeconds } → waits up to 15 s (so you
 *      can lock the phone), then sends the push and returns { sent: true }.
 *
 * Stateless: nothing is stored. The phone sends its own push subscription with
 * each request, and the payload is end-to-end encrypted by the Web Push
 * standard, so Apple's push service can't read it.
 *
 * Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT in Vercel
 * (generate with `npx web-push generate-vapid-keys`). No account required.
 */
import { sendNotification, setVapidDetails } from 'web-push'

const PUSH_HOSTS = /(^|\.)push\.apple\.com$|^fcm\.googleapis\.com$|^updates\.push\.services\.mozilla\.com$|(^|\.)notify\.windows\.com$/

type Body = {
  subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  title?: unknown
  body?: unknown
  delaySeconds?: unknown
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

function configured() {
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subject } = process.env
  if (!pub || !priv || !subject) return null
  try {
    // Trim: a pasted value with a trailing newline would make the keys invalid.
    setVapidDetails(subject.trim(), pub.trim(), priv.trim())
  } catch {
    console.error('push: VAPID settings are invalid')
    return null
  }
  return pub.trim()
}

export function GET(): Response {
  const publicKey = configured()
  return publicKey ? json(200, { publicKey }) : json(503, { error: 'not_configured' })
}

export async function POST(request: Request): Promise<Response> {
  if (!configured()) return json(503, { error: 'not_configured' })
  let input: Body
  try {
    input = (await request.json()) as Body
  } catch {
    return json(400, { error: 'bad_json' })
  }
  const endpoint = input.subscription?.endpoint
  const p256dh = input.subscription?.keys?.p256dh
  const auth = input.subscription?.keys?.auth
  let host = ''
  try {
    host = typeof endpoint === 'string' ? new URL(endpoint).hostname : ''
  } catch {
    /* invalid URL */
  }
  // Only real browser push services, so this can't be used to make requests elsewhere.
  if (!PUSH_HOSTS.test(host) || typeof p256dh !== 'string' || typeof auth !== 'string') return json(400, { error: 'bad_subscription' })

  const title = typeof input.title === 'string' ? input.title.slice(0, 80) : 'CareCircle'
  const body = typeof input.body === 'string' ? input.body.slice(0, 160) : 'You have a reminder.'
  const delay = Math.min(15, Math.max(0, Number(input.delaySeconds) || 0))
  if (delay) await new Promise((r) => setTimeout(r, delay * 1000))

  try {
    // A unique tag so a repeat reminder alerts again instead of silently replacing the last one.
    await sendNotification({ endpoint: endpoint as string, keys: { p256dh, auth } }, JSON.stringify({ title, body, tag: `carecircle-${Date.now()}` }), { TTL: 120, urgency: 'high' })
    return json(200, { sent: true })
  } catch (error) {
    // Log only the status from the push service, never the content.
    const status = (error as { statusCode?: number }).statusCode
    console.error('push failed', status ?? 'unknown')
    return json(status === 404 || status === 410 ? 410 : 502, { error: status === 404 || status === 410 ? 'expired' : 'push_failed' })
  }
}

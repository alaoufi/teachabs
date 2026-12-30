import { generateRequestDetails } from 'web-push'
import { q } from './db'
import { appUrl } from './env'
import { vapidKeys } from './keys'

// نقبل خدمات المتصفحات المعروفة فقط، حتى لا يُستغل الخادم لإرسال طلبات لعناوين عشوائية
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/]

export function validEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && !u.port && HOSTS.some((h) => h.test(u.hostname))
  } catch { return false }
}

export async function pushWeb(cardId: string, payload: { title: string; body: string; url: string; tag: string }) {
  const subs = await q<{ endpoint: string; p256dh: string; auth: string }>(
    'select endpoint, p256dh, auth from push_subs where card_id = ?1', [cardId])
  await Promise.all(subs.map(async (s) => {
    const r = await generateRequestDetails(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
      { TTL: 3600, urgency: 'high', vapidDetails: { subject: appUrl(), ...vapidKeys() } })
    const headers = new Headers(r.headers as Record<string, string>)
    headers.delete('content-length')
    const res = await fetch(r.endpoint, {
      method: 'POST', headers, body: new Uint8Array(r.body as Buffer), signal: AbortSignal.timeout(8000),
    })
    if (res.status === 404 || res.status === 410) await q('delete from push_subs where endpoint = ?1', [s.endpoint])
    else if (!res.ok) console.error('web push failed', res.status)
  }))
}

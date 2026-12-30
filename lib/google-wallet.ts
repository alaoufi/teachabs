import { createSign } from 'node:crypto'
import { q } from './db'
import { appUrl } from './env'
import { statusText } from './message'
import { getCard, latestOrder } from './store'

const API = 'https://walletobjects.googleapis.com/walletobjects/v1'
const account = () => JSON.parse(process.env.GOOGLE_WALLET_SERVICE_ACCOUNT!) as { client_email: string; private_key: string }
const objectId = (cardId: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.card-${cardId}`
const classId = (shopId: string) => `${process.env.GOOGLE_WALLET_ISSUER_ID}.shop-${shopId}`

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
function signJwt(claims: object) {
  const a = account()
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: a.client_email, iat: Math.floor(Date.now() / 1000), ...claims })}`
  return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(a.private_key, 'base64url')}`
}

let token: { value: string; until: number } | undefined
async function accessToken() {
  if (token && token.until > Date.now()) return token.value
  const aud = 'https://oauth2.googleapis.com/token'
  const res = await fetch(aud, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: signJwt({
        aud, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    }),
  })
  if (!res.ok) throw new Error(`Google auth failed: ${res.status}`)
  const data = await res.json() as { access_token: string; expires_in: number }
  token = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 }
  return token.value
}

async function call(method: 'POST' | 'PATCH', path: string, data: unknown) {
  const res = await fetch(`${API}/${path}`, {
    method, body: JSON.stringify(data), signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok && res.status !== 404 && res.status !== 409) throw new Error(`Google Wallet ${path}: ${res.status}`)
  return { status: res.status, data: await res.json().catch(() => null) as any }
}

const text = (value: string) => ({ defaultValue: { language: 'ar', value } })

export async function googleObject(cardId: string) {
  const card = (await getCard(cardId))!
  const order = await latestOrder(cardId)
  return {
    id: objectId(cardId), classId: classId(card.shop_id), state: 'ACTIVE',
    cardTitle: text(card.shop_name),
    header: text(order ? statusText(order) : 'لا يوجد طلب حالي'),
    hexBackgroundColor: order?.status === 'ready' ? '#0B8F4D' : '#16302B',
    textModulesData: [{ id: 'stamps', header: 'الأختام', body: `${card.stamps} من ${card.stamp_goal}` }],
    barcode: { type: 'QR_CODE', value: card.token },
  }
}

export async function googleSaveUrl(cardId: string) {
  const object = await googleObject(cardId)
  const made = await call('POST', 'genericClass', { id: object.classId })
  if (made.status === 404) throw new Error('Google Wallet issuer not found')
  const inserted = await call('POST', 'genericObject', object)
  if (inserted.status === 409) await call('PATCH', `genericObject/${object.id}`, object)

  return `https://pay.google.com/gp/v/save/${signJwt({
    aud: 'google', typ: 'savetowallet', origins: [appUrl()],
    payload: { genericObjects: [{ id: object.id, classId: object.classId }] },
  })}`
}

/** يحدّث البطاقة، ويرسل تنبيهًا عند الجاهزية فقط (حد Google هو 3 تنبيهات لكل بطاقة في اليوم) */
export async function syncGoogle(cardId: string, notify?: { id: string; title: string; body: string }) {
  const object = await googleObject(cardId)
  const res = await call('PATCH', `genericObject/${object.id}`, object)
  if (res.status === 404) return // العميل لم يطلب بطاقة Google أصلًا
  if (notify) {
    await call('POST', `genericObject/${object.id}/addMessage`, {
      message: { id: notify.id, header: notify.title, body: notify.body, messageType: 'TEXT_AND_NOTIFY' },
    })
  }
  await q('update cards set google_saved = ?2 where id = ?1', [cardId, res.data?.hasUsers === true ? 1 : 0])
}

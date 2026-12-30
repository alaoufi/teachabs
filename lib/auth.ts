import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { sessionSecret } from './keys'

const scryptAsync = promisify(scrypt) as (p: string, s: string, n: number, o: { N: number }) => Promise<Buffer>
export const SESSION_COOKIE = 'jahiz_shop'
export const DEVICE_COOKIE = 'jahiz_device'
export const SESSION_SECONDS = 60 * 60 * 24 * 30

export const newToken = () => randomBytes(16).toString('base64url')

export function safeEqual(a: string, b: string) {
  const x = createHmac('sha256', 'cmp').update(a).digest()
  const y = createHmac('sha256', 'cmp').update(b).digest()
  return timingSafeEqual(x, y)
}

/** توقيع مرتبط بغرض محدد، فلا يصلح توقيع بطاقة كجلسة دخول */
export const sign = (purpose: string, value: string) =>
  createHmac('sha256', sessionSecret()).update(`${purpose}:${value}`).digest('base64url')

/** ينقل بطاقة العميل من سفاري إلى أيقونة الشاشة الرئيسية، لأن آيفون يفصل ملفات الارتباط بينهما */
export const cardKey = (cardId: string) => `${cardId}.${sign('card', cardId)}`
export function readCardKey(value: string) {
  const [id, mac] = value.split('.')
  return id && mac && safeEqual(mac, sign('card', id)) ? id : null
}

// N=4096 حتى يبقى الدخول ضمن حد المعالجة في خطة Cloudflare المجانية، ومعه حد للمحاولات
const COST = 4096
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${COST}:${salt}:${(await scryptAsync(password, salt, 32, { N: COST })).toString('hex')}`
}

export async function checkPassword(password: string, stored: string) {
  const [cost, salt, hash] = stored.split(':')
  return timingSafeEqual(await scryptAsync(password, salt, 32, { N: Number(cost) }), Buffer.from(hash, 'hex'))
}

export function makeSession(shopId: string, now = Date.now()) {
  const body = `${shopId}.${Math.floor(now / 1000) + SESSION_SECONDS}`
  return `${body}.${sign('session', body)}`
}

export function readSession(value: string | undefined, now = Date.now()) {
  const [shopId, exp, mac] = (value ?? '').split('.')
  if (!shopId || !exp || !mac) return null
  if (!safeEqual(mac, sign('session', `${shopId}.${exp}`))) return null
  return Number(exp) * 1000 > now ? shopId : null
}

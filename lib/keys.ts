import { createECDH, createHmac } from 'node:crypto'

// كل المفاتيح تُشتق من ADMIN_KEY، فيكفي سر واحد للنشر.
// تغييره يعني تسجيل دخول جديد للمحلات وإعادة تفعيل التنبيهات عند العملاء.
export function adminKey() {
  const key = process.env.ADMIN_KEY
  if (key && key.length >= 16) return key
  if (process.env.NODE_ENV === 'production') throw new Error('ADMIN_KEY (16+ chars) is required')
  return 'dev-only-admin-key'
}
const derive = (purpose: string) => createHmac('sha256', adminKey()).update(`jahiz:${purpose}`).digest()

export const sessionSecret = () => derive('session').toString('hex')

export function vapidKeys() {
  const seed = derive('vapid')
  const ecdh = createECDH('prime256v1')
  ecdh.setPrivateKey(seed)
  return { publicKey: ecdh.getPublicKey('base64url'), privateKey: seed.toString('base64url') }
}

import { beforeAll, expect, test } from 'vitest'
process.env.LOCAL_DB = ':memory:'
const { q } = await import('../lib/db')
const s = await import('../lib/store')
const auth = await import('../lib/auth')
const { validEndpoint } = await import('../lib/webpush')

let shop: S, other: S
type S = NonNullable<Awaited<ReturnType<typeof s.getShop>>>
const make = async (slug: string) => {
  await q(`insert into shops (id, slug, name, password_hash, stamp_goal) values (?1, ?1, ?1, 'x', 2)`, [slug])
  return (await s.getShop(slug))!
}
beforeAll(async () => { shop = await make('a'); other = await make('b') })

test('الترقيم متسلسل بلا تكرار حتى مع الطلبات المتزامنة', async () => {
  const at = Date.parse('2026-01-10T12:00:00Z')
  const made = await Promise.all(Array.from({ length: 25 }, () => s.createOrder(shop, at)))
  expect(made.map((o) => o.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
  expect(new Set(made.map((o) => o.token)).size).toBe(25)
})

test('اليوم يبدأ 5 فجرًا بتوقيت الرياض وليس عند منتصف الليل', async () => {
  const id = await make('day')
  const at = (t: string) => s.createOrder(id, Date.parse(`2026-02-${t}+03:00`))
  expect((await at('01T23:50:00')).number).toBe(1)
  expect((await at('02T00:10:00')).number).toBe(2)
  expect((await at('02T04:59:00')).number).toBe(3)
  expect(await at('02T05:00:00')).toMatchObject({ number: 1, business_day: '2026-02-02' })
})

test('طلبات الأمس تختفي من الشاشة وتنتهي صفحتها', async () => {
  const old = await s.createOrder(other, Date.now() - 3 * 864e5)
  expect((await s.getOrder(old.token))!.status).toBe('expired')
  expect(await s.listBoard(other)).toEqual([])
  expect(await s.act(other.id, old.id, 'ready')).toBe(false)
})

test('دورة كاملة: ربط، جاهز، استلام، ختم واحد، ثم مكافأة', async () => {
  const id = await make('flow')
  for (let i = 1; i <= 2; i++) {
    const { id: oid, token } = await s.createOrder(id)
    await s.claim((await s.getOrder(token))!, 'phone')
    expect(await s.act(id.id, oid, 'pickup')).toBe(false)
    expect(await s.act(id.id, oid, 'ready')).toBe(true)
    expect(await s.act(id.id, oid, 'ready')).toBe(false)
    const done = await Promise.all([s.act(id.id, oid, 'pickup'), s.act(id.id, oid, 'pickup')])
    expect(done.filter(Boolean)).toHaveLength(1)
    expect((await s.cardForDevice(id.id, 'phone'))!.stamps).toBe(i)
  }
  const o = await s.createOrder(id)
  await s.claim((await s.getOrder(o.token))!, 'phone')
  expect(await s.act(id.id, o.id, 'redeem')).toBe(true)
  expect(await s.act(id.id, o.id, 'redeem')).toBe(false)
  expect((await s.cardForDevice(id.id, 'phone'))!.stamps).toBe(0)
})

test('أول جوال يمسح الرمز هو صاحب الطلب', async () => {
  const o = await s.createOrder(shop)
  const first = await s.claim((await s.getOrder(o.token))!, 'one')
  await s.claim((await s.getOrder(o.token))!, 'two')
  expect((await s.getOrder(o.token))!.card_id).toBe(first.id)
})

test('محل لا يستطيع لمس طلبات محل آخر أو بطاقاته', async () => {
  const o = await s.createOrder(shop)
  for (const a of ['ready', 'cancel'] as const) expect(await s.act(other.id, o.id, a)).toBe(false)
  const theirs = await s.createOrder(other)
  const card = await s.claim((await s.getOrder(theirs.token))!, 'x')
  expect(await s.linkCard(shop.id, o.id, card.token)).toBe(false)
})

test('الجلسة المزورة أو المنتهية مرفوضة', () => {
  const good = auth.makeSession('id1')
  expect(auth.readSession(good)).toBe('id1')
  expect(auth.readSession(good.replace('id1', 'id2'))).toBeNull()
  expect(auth.readSession(good, Date.now() + 40 * 864e5)).toBeNull()
  expect(auth.readSession(undefined)).toBeNull()
})

test('مفتاح البطاقة لا يمكن تزويره', () => {
  const k = auth.cardKey('c1')
  expect(auth.readCardKey(k)).toBe('c1')
  expect(auth.readCardKey(k.replace('c1', 'c2'))).toBeNull()
})

test('المفاتيح المشتقة ثابتة وصالحة لإرسال التنبيهات', async () => {
  const { vapidKeys } = await import('../lib/keys')
  const { generateRequestDetails, generateVAPIDKeys } = await import('web-push')
  const keys = vapidKeys()
  expect(vapidKeys()).toEqual(keys)
  const details = await generateRequestDetails(
    { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: generateVAPIDKeys().publicKey, auth: 'AAAAAAAAAAAAAAAAAAAAAA' } },
    'hi', { vapidDetails: { subject: 'https://x.com', ...keys } })
  expect(details.headers.Authorization).toContain(keys.publicKey)
})

test('عناوين التنبيه من خدمات المتصفحات فقط', () => {
  expect(validEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true)
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/', 'https://fcm.googleapis.com.evil.com/', 5])
    expect(validEndpoint(bad)).toBe(false)
})

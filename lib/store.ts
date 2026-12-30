import { newToken } from './auth'
import { batch, q } from './db'

export type Status = 'preparing' | 'ready' | 'picked_up' | 'cancelled' | 'expired'
export type Shop = {
  id: string; slug: string; name: string; stamp_goal: number; late_minutes: number
  timezone: string; day_start_hour: number
}
export type BoardOrder = {
  id: string; number: number; token: string; status: Status; remind_count: number
  waited: number; ready_for: number | null
  linked: number; alerts: number; stamps: number | null
}
export type CustomerOrder = {
  id: string; number: number; status: Status; card_id: string | null; remind_count: number
  shop_id: string; shop_name: string; stamp_goal: number
}
export type Card = {
  id: string; shop_id: string; token: string; stamps: number; google_saved: number
}

/** يوم العمل: يبدأ في الساعة التي يحددها المحل، وليس عند منتصف الليل */
export function businessDay(shop: { timezone: string; day_start_hour: number }, at = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: shop.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour - shop.day_start_hour)).toISOString().slice(0, 10)
}

export async function getShop(id: string) {
  return (await q<Shop>(
    `select id, slug, name, stamp_goal, late_minutes, timezone, day_start_hour
     from shops where id = ?1`, [id]))[0] ?? null
}

/** رقم جديد: العدّاد والطلب في عملية واحدة، فلا يتكرر الرقم حتى لو ضغط كاشيران معًا */
export async function createOrder(shop: Shop, at = Date.now()) {
  const day = businessDay(shop, at)
  const [, rows] = await batch([
    [`insert into counters (shop_id, business_day, last_number) values (?1, ?2, 1)
      on conflict (shop_id, business_day) do update set last_number = last_number + 1`, [shop.id, day]],
    [`insert into orders (id, shop_id, business_day, number, token, created_at)
      select ?3, shop_id, business_day, last_number, ?4, ?5 from counters
      where shop_id = ?1 and business_day = ?2
      returning id, number, token, business_day`,
    [shop.id, day, crypto.randomUUID(), newToken(), at]],
  ])
  return rows[0] as { id: string; number: number; token: string; business_day: string }
}

export async function listBoard(shop: Shop) {
  const now = Date.now()
  const [, rows] = await batch([
    [`update orders set status = 'expired'
      where shop_id = ?1 and status in ('preparing', 'ready') and business_day < ?2`,
    [shop.id, businessDay(shop, now)]],
    [`select o.id, o.number, o.token, o.status, o.remind_count,
        (?2 - o.created_at) / 1000 as waited, (?2 - o.ready_at) / 1000 as ready_for,
        o.card_id is not null as linked, c.stamps,
        (coalesce(c.google_saved, 0)
          or exists (select 1 from push_subs p where p.card_id = o.card_id)) as alerts
      from orders o left join cards c on c.id = o.card_id
      where o.shop_id = ?1 and o.status in ('preparing', 'ready')
      order by o.business_day, o.number`, [shop.id, now]],
  ])
  return rows as BoardOrder[]
}

export type Action = 'ready' | 'remind' | 'pickup' | 'cancel' | 'redeem'

/** يرجع false إذا كان الطلب في حالة لا تسمح بالإجراء (مثل ضغطة مكررة) */
export async function act(shopId: string, orderId: string, action: Action) {
  const own = 'id = ?1 and shop_id = ?2'
  const p = [orderId, shopId]
  switch (action) {
    case 'ready': return (await q(
      `update orders set status = 'ready', ready_at = ?3 where ${own} and status = 'preparing' returning id`,
      [...p, Date.now()])).length > 0
    case 'remind': return (await q(
      `update orders set remind_count = remind_count + 1 where ${own} and status = 'ready' returning id`, p)).length > 0
    case 'cancel': return (await q(
      `update orders set status = 'cancelled' where ${own} and status in ('preparing', 'ready') returning id`, p)).length > 0
    case 'pickup': return (await batch([
      // الختم أولًا ثم تغيير الحالة، في عملية واحدة: ختم واحد فقط لكل طلب
      [`update cards set stamps = stamps + 1
        where id = (select card_id from orders where ${own} and status = 'ready')`, p],
      [`update orders set status = 'picked_up' where ${own} and status = 'ready' returning id`, p],
    ]))[1].length > 0
    case 'redeem': return (await q(
      `update cards set stamps = stamps - (select stamp_goal from shops where id = ?2)
       where id = (select card_id from orders where ${own} and status in ('preparing', 'ready'))
         and stamps >= (select stamp_goal from shops where id = ?2) returning id`, p)).length > 0
  }
}

export async function linkCard(shopId: string, orderId: string, cardToken: string) {
  return (await q(
    `update orders set card_id = (select id from cards where token = ?3 and shop_id = ?2)
     where id = ?1 and shop_id = ?2 and status in ('preparing', 'ready')
       and exists (select 1 from cards where token = ?3 and shop_id = ?2) returning id`,
    [orderId, shopId, cardToken])).length > 0
}

async function customerOrder(where: string, value: string): Promise<CustomerOrder | null> {
  const [row] = await q(
    `select o.id, o.number, o.card_id, o.remind_count, o.shop_id, o.status, o.business_day,
       s.name as shop_name, s.stamp_goal, s.timezone, s.day_start_hour
     from orders o join shops s on s.id = o.shop_id where ${where}`, [value])
  if (!row) return null
  const { business_day, timezone, day_start_hour, ...order } = row
  const open = order.status === 'preparing' || order.status === 'ready'
  if (open && business_day < businessDay({ timezone, day_start_hour })) order.status = 'expired'
  return order as CustomerOrder
}
export const getOrder = (token: string) => customerOrder('o.token = ?1', token)
export const getOrderById = (id: string) => customerOrder('o.id = ?1', id)
export const latestOrder = (cardId: string) =>
  customerOrder('o.card_id = ?1 order by o.created_at desc limit 1', cardId)

const CARD = 'id, shop_id, token, stamps, google_saved'

/** أول جوال يمسح الرمز يأخذ الطلب. من يمسحه بعده يرى الحالة فقط. */
export async function claim(order: CustomerOrder, deviceId: string) {
  const [, , rows] = await batch([
    [`insert into cards (id, shop_id, device_id, token) values (?1, ?2, ?3, ?4)
      on conflict (shop_id, device_id) do nothing`, [crypto.randomUUID(), order.shop_id, deviceId, newToken()]],
    [`update orders set card_id = (select id from cards where shop_id = ?2 and device_id = ?3)
      where id = ?1 and card_id is null and status in ('preparing', 'ready')`, [order.id, order.shop_id, deviceId]],
    [`select ${CARD} from cards where shop_id = ?1 and device_id = ?2`, [order.shop_id, deviceId]],
  ])
  return rows[0] as Card
}

export async function cardForDevice(shopId: string, deviceId: string) {
  return (await q<Card>(
    `select ${CARD} from cards where shop_id = ?1 and device_id = ?2`, [shopId, deviceId]))[0] ?? null
}

export async function getCard(id: string) {
  return (await q<Card & { shop_name: string; stamp_goal: number }>(
    `select c.id, c.shop_id, c.token, c.stamps, c.google_saved, s.name as shop_name, s.stamp_goal
     from cards c join shops s on s.id = c.shop_id where c.id = ?1`, [id]))[0] ?? null
}

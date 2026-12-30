import { q } from './db'
import { appUrl, googleEnabled } from './env'
import { statusText } from './message'
import { getOrderById } from './store'
import { pushWeb } from './webpush'

/** يحدّث بطاقة العميل. مع alert يصله تنبيه أيضًا. فشل قناة لا يوقف الأخرى. */
export async function syncCustomer(orderId: string, alert: boolean) {
  const order = await getOrderById(orderId)
  if (!order?.card_id) return
  const [{ token }] = await q<{ token: string }>('select token from orders where id = ?1', [orderId])
  const title = statusText(order)
  const body = `تفضل بالاستلام من ${order.shop_name}`
  const results = await Promise.allSettled([
    alert ? pushWeb(order.card_id, { title, body, url: `${appUrl()}/o/${token}`, tag: orderId }) : null,
    googleEnabled()
      ? import('./google-wallet').then(({ syncGoogle }) =>
        syncGoogle(order.card_id!, alert ? { id: `${orderId}-${order.remind_count}`, title, body } : undefined))
      : null,
  ])
  for (const r of results) if (r.status === 'rejected') console.error('notify channel failed', r.reason?.message)
}

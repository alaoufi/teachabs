import { cookies } from 'next/headers'
import { after } from 'next/server'
import { DEVICE_COOKIE, newToken } from '@/lib/auth'
import { customerView } from '@/lib/customer'
import { cookieOptions, deviceId, fail } from '@/lib/http'
import { syncCustomer } from '@/lib/notify'
import { claim, getOrder } from '@/lib/store'

export async function POST(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const order = await getOrder(token)
  if (!order) return fail(404, 'الطلب غير موجود.')
  if (!order.card_id && (order.status === 'preparing' || order.status === 'ready')) {
    const device = (await deviceId()) ?? newToken()
    ;(await cookies()).set(DEVICE_COOKIE, device, cookieOptions(60 * 60 * 24 * 400))
    await claim(order, device)
    // البطاقة المحفوظة من زيارة سابقة تعرض الرقم الجديد
    after(() => syncCustomer(order.id, false))
  }
  return Response.json(await customerView((await getOrder(token))!))
}

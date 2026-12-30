import { notFound } from 'next/navigation'
import { customerView } from '@/lib/customer'
import { googleEnabled } from '@/lib/env'
import { vapidKeys } from '@/lib/keys'
import { getOrder } from '@/lib/store'
import Pager from './pager'

export const dynamic = 'force-dynamic'
export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const order = await getOrder(token)
  if (!order) notFound()
  return <Pager token={token} initial={await customerView(order)}
    google={googleEnabled()} vapid={vapidKeys().publicKey} />
}

import { customerView } from '@/lib/customer'
import { fail } from '@/lib/http'
import { getOrder } from '@/lib/store'

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const order = await getOrder((await params).token)
  return order ? Response.json(await customerView(order)) : fail(404, 'الطلب غير موجود.')
}

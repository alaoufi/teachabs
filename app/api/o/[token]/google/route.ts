import { ownOrder } from '@/lib/customer'
import { googleEnabled } from '@/lib/env'
import { fail } from '@/lib/http'

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!googleEnabled()) return fail(404, 'محفظة Google غير مفعّلة.')
  const own = await ownOrder((await params).token)
  if (!own) return fail(403, 'هذا الطلب مربوط بجوال آخر.')
  const { googleSaveUrl } = await import('@/lib/google-wallet')
  return Response.redirect(await googleSaveUrl(own.card.id), 302)
}

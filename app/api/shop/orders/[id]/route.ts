import { after } from 'next/server'
import { body, fail, isUuid, sessionShop, str } from '@/lib/http'
import { syncCustomer } from '@/lib/notify'
import { type Action, act, linkCard } from '@/lib/store'

const ACTIONS: Action[] = ['ready', 'remind', 'pickup', 'cancel', 'redeem']

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const shopId = await sessionShop()
  if (!shopId) return fail(401, 'سجّل الدخول من جديد.')
  const { id } = await params
  const data = await body(req)
  const action = str(data.action)
  if (!isUuid(id)) return fail(404, 'الطلب غير موجود.')

  if (action === 'link') {
    if (!(await linkCard(shopId, id, str(data.card)))) return fail(404, 'هذه البطاقة ليست من بطاقات المحل.')
  } else if (!ACTIONS.includes(action as Action)) {
    return fail(400, 'إجراء غير معروف.')
  } else if (!(await act(shopId, id, action as Action))) {
    return fail(409, 'تغيّرت حالة الطلب من جهاز آخر.')
  }
  after(() => syncCustomer(id, action === 'ready' || action === 'remind'))
  return Response.json({ ok: true })
}

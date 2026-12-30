import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { DEVICE_COOKIE, readCardKey } from '@/lib/auth'
import { q } from '@/lib/db'
import { cookieOptions, fail } from '@/lib/http'

/** يُفتح من أيقونة الشاشة الرئيسية: يعرّف التطبيق بالبطاقة ثم يعرض آخر طلب */
export async function GET(req: Request) {
  const id = readCardKey(new URL(req.url).searchParams.get('k') ?? '')
  const [row] = id ? await q<{ device_id: string; token: string }>(
    `select c.device_id, o.token from cards c join orders o on o.card_id = c.id
     where c.id = ?1 order by o.created_at desc limit 1`, [id]) : []
  if (!row) return fail(404, 'لا يوجد طلب لهذه البطاقة.')
  ;(await cookies()).set(DEVICE_COOKIE, row.device_id, cookieOptions(60 * 60 * 24 * 400))
  redirect(`/o/${row.token}`)
}

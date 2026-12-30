import { cookies } from 'next/headers'
import { SESSION_COOKIE, SESSION_SECONDS, checkPassword, makeSession } from '@/lib/auth'
import { q } from '@/lib/db'
import { body, cookieOptions, fail, str } from '@/lib/http'

export async function POST(req: Request) {
  const data = await body(req)
  const slug = str(data.slug, 60).toLowerCase()
  const password = typeof data.password === 'string' ? data.password.slice(0, 200) : ''
  // نحجز المحاولة قبل فحص كلمة المرور، فلا تنفع المحاولات المتزامنة
  const [shop] = await q<{ id: string; password_hash: string }>(
    `update shops set
       locked_until = case when failed_logins >= 9 then ?2 + 300000 else 0 end,
       failed_logins = case when failed_logins >= 9 then 0 else failed_logins + 1 end
     where slug = ?1 and locked_until < ?2 returning id, password_hash`, [slug, Date.now()])
  if (!shop || !(await checkPassword(password, shop.password_hash))) {
    return fail(401, 'اسم المحل أو كلمة المرور غير صحيحة. بعد 10 محاولات يتوقف الدخول 5 دقائق.')
  }
  await q('update shops set failed_logins = 0, locked_until = 0 where id = ?1', [shop.id])
  ;(await cookies()).set(SESSION_COOKIE, makeSession(shop.id), cookieOptions(SESSION_SECONDS))
  return Response.json({ ok: true })
}

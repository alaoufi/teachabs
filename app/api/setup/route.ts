import { hashPassword, safeEqual } from '@/lib/auth'
import { q } from '@/lib/db'
import { adminKey } from '@/lib/keys'
import { body, fail, str } from '@/lib/http'

const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** إنشاء محل، أو تحديث إعداداته إذا كان الرمز موجودًا */
export async function POST(req: Request) {
  const data = await body(req)
  if ((process.env.ADMIN_KEY ?? '').length < 16) return fail(503, 'أضف السر ADMIN_KEY (16 حرفًا على الأقل) في إعدادات Cloudflare أولًا.')
  if (!safeEqual(str(data.key), adminKey())) return fail(401, 'مفتاح الإدارة غير صحيح.')
  const slug = str(data.slug, 60).toLowerCase()
  const name = str(data.name, 60)
  const password = typeof data.password === 'string' ? data.password : ''
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return fail(400, 'رمز المحل: حروف إنجليزية وأرقام وشرطات فقط.')
  if (!name) return fail(400, 'اكتب اسم المحل.')
  if (password.length < 8 || password.length > 200) return fail(400, 'كلمة المرور 8 أحرف على الأقل.')
  await q(
    `insert into shops (id, slug, name, password_hash, day_start_hour, stamp_goal, late_minutes)
     values (?1, ?2, ?3, ?4, ?5, ?6, ?7)
     on conflict (slug) do update set name = ?3, password_hash = ?4, day_start_hour = ?5,
       stamp_goal = ?6, late_minutes = ?7, failed_logins = 0, locked_until = 0`,
    [crypto.randomUUID(), slug, name, await hashPassword(password),
      int(data.dayStart, 0, 23, 5), int(data.goal, 1, 100, 10), int(data.late, 1, 600, 15)])
  return Response.json({ ok: true })
}

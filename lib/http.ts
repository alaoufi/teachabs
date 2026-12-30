import { cookies } from 'next/headers'
import { DEVICE_COOKIE, SESSION_COOKIE, readSession } from './auth'

export const fail = (status: number, error: string) => Response.json({ error }, { status })
export const sessionShop = async () => readSession((await cookies()).get(SESSION_COOKIE)?.value)
export const deviceId = async () => (await cookies()).get(DEVICE_COOKIE)?.value
export const cookieOptions = (maxAge: number) => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge,
  secure: process.env.NODE_ENV === 'production',
})
export async function body(req: Request): Promise<Record<string, unknown>> {
  const data = await req.json().catch(() => null)
  return data && typeof data === 'object' ? data : {}
}
export const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const isUuid = (v: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)

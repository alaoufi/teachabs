/** طلب JSON يرمي رسالة عربية مفهومة عند الفشل */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
export async function api<T = any>(url: string, data?: unknown, keepalive = false): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, data === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive,
    })
  } catch { throw new ApiError('لا يوجد اتصال بالإنترنت.', 0) }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(out.error ?? 'حدث خطأ، حاول مرة أخرى.', res.status)
  return out
}

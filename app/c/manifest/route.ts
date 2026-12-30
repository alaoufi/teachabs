import { readCardKey } from '@/lib/auth'
import { fail } from '@/lib/http'

export function GET(req: Request) {
  const k = new URL(req.url).searchParams.get('k') ?? ''
  if (!readCardKey(k)) return fail(404, 'غير موجود.')
  return Response.json({
    name: 'جاهز', short_name: 'جاهز', lang: 'ar', dir: 'rtl', start_url: `/c?k=${k}`, scope: '/',
    display: 'standalone', background_color: '#16302B', theme_color: '#16302B',
    icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
  }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-store' } })
}

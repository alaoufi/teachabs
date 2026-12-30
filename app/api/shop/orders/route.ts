import { fail, sessionShop } from '@/lib/http'
import { createOrder, getShop, listBoard } from '@/lib/store'

async function shop() {
  const id = await sessionShop()
  return id ? getShop(id) : null
}

export async function GET() {
  const s = await shop()
  return s ? Response.json({ orders: await listBoard(s) }) : fail(401, 'سجّل الدخول من جديد.')
}

export async function POST() {
  const s = await shop()
  return s ? Response.json({ order: await createOrder(s) }) : fail(401, 'سجّل الدخول من جديد.')
}

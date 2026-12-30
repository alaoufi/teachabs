import { getCloudflareContext } from '@opennextjs/cloudflare'

type Row = Record<string, any>
export type Stmt = [sql: string, params?: (string | number | null)[]]
type Run = (stmts: Stmt[]) => Promise<Row[][]>

function d1(): Run | null {
  let db: any
  try { db = (getCloudflareContext().env as any).DB } catch { return null }
  if (!db) return null
  return async (stmts) => {
    const res = await db.batch(stmts.map(([sql, params = []]) => db.prepare(sql).bind(...params)))
    return res.map((r: any) => r.results ?? [])
  }
}

// قاعدة محلية للتطوير والاختبارات فقط. على Cloudflare نستخدم D1 دائمًا.
const store = globalThis as unknown as { jahizLocal?: Promise<Run> }
async function local(): Promise<Run> {
  const load = (name: string) => process.getBuiltinModule(name as 'fs') as any
  const { DatabaseSync } = load('node:sqlite')
  const fs = load('node:fs')
  const file = process.env.LOCAL_DB ?? '.data/jahiz.db'
  if (file !== ':memory:') fs.mkdirSync('.data', { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(fs.readFileSync('db/schema.sql', 'utf8'))
  return async (stmts) => {
    db.exec('begin immediate')
    try {
      const out = stmts.map(([sql, params = []]) => db.prepare(sql).all(...params))
      db.exec('commit')
      return out
    } catch (e) { db.exec('rollback'); throw e }
  }
}

/** ينفذ عدة أوامر كعملية واحدة: إما كلها أو لا شيء */
export async function batch(stmts: Stmt[]): Promise<Row[][]> {
  return (d1() ?? (await (store.jahizLocal ??= local())))(stmts)
}
export async function q<T = Row>(sql: string, params: Stmt[1] = []): Promise<T[]> {
  return (await batch([[sql, params]]))[0] as T[]
}

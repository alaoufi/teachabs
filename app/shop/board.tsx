'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { BoardOrder } from '@/lib/store'
import { ApiError, api } from '../client'

const UNDO_MS = 4000
const minutes = (s: number) => {
  const m = Math.max(0, Math.floor(s / 60))
  return m < 1 ? 'الآن' : m < 60 ? `منذ ${m} د` : `منذ ${Math.floor(m / 60)} س ${m % 60} د`
}

type Props = { shop: { name: string; late: number; goal: number }; initial: BoardOrder[] }
export default function Board({ shop, initial }: Props) {
  const [orders, setOrders] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState<string | null>(null)
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const run = useCallback(async (job: () => Promise<unknown>) => {
    try {
      await job()
      setOrders((await api<{ orders: BoardOrder[] }>('/api/shop/orders')).orders)
      setError('')
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) location.href = '/login'
      setError((e as Error).message)
      return false
    }
  }, [])
  const act = useCallback((id: string, data: object, keepalive = false) =>
    api(`/api/shop/orders/${id}`, data, keepalive), [])

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run(async () => {}) }
    const poll = setInterval(refresh, 4000)
    // إذا أُغلقت الشاشة أثناء مهلة التراجع، نرسل التنبيه فورًا بدل أن يضيع
    const flush = () => {
      for (const [id, t] of timers.current) { clearTimeout(t); void act(id, { action: 'ready' }, true).catch(() => {}) }
      timers.current.clear()
      setSending(new Set())
    }
    const visibility = () => (document.hidden ? flush() : refresh())
    addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(poll)
      removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [run, act])

  const stopSending = (id: string) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setSending(new Set(timers.current.keys()))
  }
  const toggleReady = (id: string) => {
    if (timers.current.has(id)) return stopSending(id)
    timers.current.set(id, setTimeout(async () => {
      timers.current.delete(id)
      await run(() => act(id, { action: 'ready' }))
      setSending(new Set(timers.current.keys()))
    }, UNDO_MS))
    setSending(new Set(timers.current.keys()))
  }
  const create = async () => {
    setBusy(true)
    let id = ''
    if (await run(async () => { id = (await api('/api/shop/orders', {})).order.id })) setSheet(id)
    setBusy(false)
  }

  const preparing = orders.filter((o) => o.status === 'preparing')
  const ready = orders.filter((o) => o.status === 'ready')
  const open = orders.find((o) => o.id === sheet)

  return (
    <main className="board">
      <header className="top">
        <h1>{shop.name}</h1>
        <button onClick={async () => { await api('/api/logout', {}).catch(() => {}); location.href = '/login' }}>خروج</button>
      </header>
      {error && <p className="offline" role="alert">{error}</p>}
      <div className="lanes">
        <section>
          <h2>قيد التحضير <span>{preparing.length}</span></h2>
          {!preparing.length && <p className="none">لا توجد طلبات. اضغط «طلب جديد» ليظهر الرقم والرمز.</p>}
          <div className="grid">
            {preparing.map((o) => {
              const going = sending.has(o.id)
              return (
                <article key={o.id} className={`ticket ${going ? 'sending' : o.waited >= shop.late * 60 ? 'late' : ''}`}>
                  <button className="main" onClick={() => toggleReady(o.id)}
                    aria-label={going ? `تراجع عن الطلب ${o.number}` : `الطلب ${o.number} جاهز`}>
                    <span className="num">{o.number}</span>
                    <span className="wait">{going ? 'اضغط للتراجع' : minutes(o.waited)}</span>
                  </button>
                  <Foot o={o} goal={shop.goal} onOpen={() => setSheet(o.id)} />
                </article>
              )
            })}
          </div>
        </section>
        <section>
          <h2>جاهز للاستلام <span>{ready.length}</span></h2>
          {!ready.length && <p className="none">اضغط رقم الطلب عند جاهزيته لينتقل هنا ويصل التنبيه للعميل.</p>}
          <div className="grid">
            {ready.map((o) => (
              <article key={o.id} className="ticket ready">
                <button className="main" onClick={() => run(() => act(o.id, { action: 'pickup' }))}
                  aria-label={`تم استلام الطلب ${o.number}`}>
                  <span className="num">{o.number}</span>
                  <span className="wait">جاهز {minutes(o.ready_for ?? 0)}، اضغط عند الاستلام</span>
                </button>
                <Foot o={o} goal={shop.goal} onOpen={() => setSheet(o.id)} />
              </article>
            ))}
          </div>
        </section>
      </div>
      <div className="dock"><button className="btn go" disabled={busy} onClick={create}>طلب جديد</button></div>
      {open && (
        <Sheet key={open.id} o={open} goal={shop.goal} onClose={() => setSheet(null)}
          act={(data) => { if (timers.current.has(open.id)) stopSending(open.id); return run(() => act(open.id, data)) }} />
      )}
    </main>
  )
}

function Foot({ o, goal, onOpen }: { o: BoardOrder; goal: number; onOpen: () => void }) {
  const reward = (o.stamps ?? 0) >= goal
  return (
    <div className="foot">
      <span className={o.linked ? 'on' : ''}>
        {reward ? 'له مكافأة' : o.alerts ? 'التنبيه مفعّل' : o.linked ? 'الصفحة فقط' : 'غير مربوط'}
      </span>
      <button onClick={onOpen} aria-label={`خيارات الطلب ${o.number}`}>خيارات</button>
    </div>
  )
}

function Sheet({ o, goal, onClose, act }: {
  o: BoardOrder; goal: number; onClose: () => void; act: (data: object) => Promise<boolean>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [svg, setSvg] = useState('')
  const [scan, setScan] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => {
    QRCode.toString(`${location.origin}/o/${o.token}`, { type: 'svg', margin: 1, color: { dark: '#16302b' } }).then(setSvg)
  }, [o.token])
  const linkCard = useCallback(async (card: string) => {
    setScan(false)
    setNote((await act({ action: 'link', card })) ? 'تم ربط البطاقة بالطلب.' : 'هذه البطاقة ليست من بطاقات المحل.')
  }, [act])

  return (
    <dialog ref={ref} onClose={onClose} aria-label={`الطلب ${o.number}`}>
      <div className="sheet">
        <div className="num">{o.number}</div>
        {scan ? <Scanner onCode={linkCard} onError={(m) => { setScan(false); setNote(m) }} /> : o.linked ? (
          <p>{o.alerts ? 'مربوط بجوال العميل، والتنبيه مفعّل.' : 'مربوط بجوال العميل. التنبيه يظهر له ما دامت الصفحة مفتوحة، فناده بالرقم أيضًا.'}
            {' '}الأختام: {o.stamps} من {goal}.</p>
        ) : (
          <><div className="qr" dangerouslySetInnerHTML={{ __html: svg }} /><p>اطلب من العميل مسح الرمز بكاميرا جواله.</p></>
        )}
        {note && <p role="status"><b>{note}</b></p>}
        {!!o.linked && (o.stamps ?? 0) >= goal && (
          <button className="btn go" onClick={() => act({ action: 'redeem' })}>صرف المكافأة ({goal} أختام)</button>
        )}
        {o.status === 'ready' && !!o.linked && (
          <button className="btn" onClick={async () => { if (await act({ action: 'remind' })) setNote('تم إرسال التذكير.') }}>تذكير العميل</button>
        )}
        {!o.linked && !scan && <button className="btn quiet" onClick={() => setScan(true)}>مسح بطاقة العميل</button>}
        <button className="btn quiet" onClick={() => ref.current?.close()}>إغلاق</button>
        <button className="btn stop" onClick={async () => {
          if (confirm(`إلغاء الطلب ${o.number}؟`) && (await act({ action: 'cancel' }))) onClose()
        }}>إلغاء الطلب</button>
      </div>
    </dialog>
  )
}

function Scanner({ onCode, onError }: { onCode: (code: string) => void; onError: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const handlers = useRef({ onCode, onError })
  handlers.current = { onCode, onError }
  useEffect(() => {
    let stop = () => {}
    let gone = false
    void import('qr-scanner').then(async ({ default: QrScanner }) => {
      if (gone || !video.current) return
      const s = new QrScanner(video.current, (r) => { s.stop(); handlers.current.onCode(r.data) }, { returnDetailedScanResult: true })
      stop = () => s.destroy()
      await s.start()
    }).catch(() => { if (!gone) handlers.current.onError('تعذر فتح الكاميرا. اسمح للمتصفح باستخدامها.') })
    return () => { gone = true; stop() }
  }, [])
  return <video ref={video} muted playsInline />
}

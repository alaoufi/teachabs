'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CustomerView } from '@/lib/customer'
import { api } from '../../client'

const key = (b64: string) =>
  Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

type Props = { token: string; initial: CustomerView; google: boolean; vapid: string }
export default function Pager({ token, initial, google, vapid }: Props) {
  const [o, setO] = useState(initial)
  const [offline, setOffline] = useState(false)
  const [armed, setArmed] = useState(false)
  const [note, setNote] = useState('')
  const [apple, setApple] = useState(true)
  const audio = useRef<AudioContext | null>(null)
  const heard = useRef(initial.status === 'ready' ? initial.reminds : -1)
  const [installable, setInstallable] = useState(false)
  const live = o.status === 'preparing' || o.status === 'ready'

  const chime = useCallback(() => {
    navigator.vibrate?.([400, 150, 400, 150, 400])
    const ctx = audio.current
    if (!ctx) return
    void ctx.resume()
    ;[0, 0.25, 0.5, 1.2, 1.45, 1.7].forEach((at, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain()
      osc.frequency.value = [660, 830, 990][i % 3]
      gain.gain.setValueAtTime(0.4, ctx.currentTime + at)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.45)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + at); osc.stop(ctx.currentTime + at + 0.5)
    })
  }, [])

  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    setApple(ios)
    // سفاري على آيفون يوفر التنبيهات فقط بعد إضافة الصفحة إلى الشاشة الرئيسية
    setInstallable(ios && !('PushManager' in window))
    api<CustomerView>(`/api/o/${token}/claim`, {}).then(setO, () => setOffline(true))
  }, [token])

  useEffect(() => {
    if (!o.install) return
    const link = document.createElement('link')
    link.rel = 'manifest'
    link.href = `/c/manifest?k=${o.install}`
    document.head.append(link)
    return () => link.remove()
  }, [o.install])

  useEffect(() => {
    if (!live) return
    const poll = () => api<CustomerView>(`/api/o/${token}`)
      .then((v) => { setO(v); setOffline(false) }, () => setOffline(true))
    const t = setInterval(poll, 4000)
    const seen = () => { if (!document.hidden) void poll() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen) }
  }, [token, live])

  useEffect(() => {
    if (o.status === 'ready' && o.reminds > heard.current) { heard.current = o.reminds; chime() }
    document.title = o.status === 'ready' ? `✅ ${o.number} جاهز` : `طلب ${o.number}`
  }, [o.status, o.reminds, o.number, chime])

  async function arm() {
    audio.current ??= new AudioContext()
    void audio.current.resume()
    setArmed(true)
    const wake = await navigator.wakeLock?.request('screen').then(() => true, () => false)
    if (o.mine && 'serviceWorker' in navigator && 'PushManager' in window) {
      try {
        if ((await Notification.requestPermission()) === 'granted') {
          await navigator.serviceWorker.register('/sw.js')
          const reg = await navigator.serviceWorker.ready
          const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(vapid) })
          await api(`/api/o/${token}/push`, sub.toJSON())
          return setNote('سيصلك تنبيه عند الجاهزية، حتى لو أغلقت الصفحة.')
        }
      } catch { /* نكمل بالصوت داخل الصفحة */ }
    }
    setNote(wake ? 'سيرن جوالك عند الجاهزية. أبقِ هذه الصفحة مفتوحة.'
      : 'سيرن جوالك عند الجاهزية. أبقِ الصفحة مفتوحة ولا تقفل الشاشة.')
  }

  const title = {
    preparing: 'قيد التحضير', ready: 'طلبك جاهز', picked_up: 'تم الاستلام، بالعافية',
    cancelled: 'أُلغي هذا الطلب', expired: 'انتهى هذا الطلب',
  }[o.status]

  return (
    <main className={`pager ${o.status === 'ready' ? 'ready' : live ? '' : 'done'}`}>
      <p className="shop">{o.shop}</p>
      <div className="face" aria-live="assertive">
        <p>رقم طلبك</p>
        <div className="big">{o.number}</div>
        <h1>{title}</h1>
        {o.status === 'ready' && <p>تفضل بالاستلام من الكاونتر</p>}
      </div>
      <div className="panel">
        {offline && live && <p role="alert"><b>انقطع الاتصال، نحاول من جديد.</b></p>}
        {o.status === 'preparing' && !armed && <button className="btn go" onClick={arm}>نبّهني عند الجاهزية</button>}
        {o.status === 'preparing' && note && <p role="status">{note}</p>}
        {o.status === 'preparing' && o.pushed && !note && <p role="status">التنبيه مفعّل على جوالك.</p>}
        {o.status === 'preparing' && o.mine && installable && !o.pushed && (
          <details className="install">
            <summary>تنبيه والشاشة مقفلة على آيفون</summary>
            <ol>
              <li>اضغط زر المشاركة في سفاري.</li>
              <li>اختر «إضافة إلى الشاشة الرئيسية».</li>
              <li>افتح «جاهز» من الشاشة الرئيسية واضغط «نبّهني».</li>
            </ol>
            <p>تفعلها مرة واحدة لهذا المحل، وتصلك تنبيهات كل طلباتك القادمة.</p>
          </details>
        )}
        {o.mine && google && !apple && (
          <a className="btn quiet" href={`/api/o/${token}/google`}>أضف البطاقة إلى محفظة Google</a>
        )}
        {o.mine && o.stamps !== null && <>
          <ul className="stamps" aria-label={`${o.stamps} من ${o.goal} أختام`}>
            {Array.from({ length: o.goal }, (_, i) => <li key={i} className={i < o.stamps! ? 'full' : ''} />)}
          </ul>
          <p className="hint">{o.stamps >= o.goal ? 'اكتملت أختامك، اطلب مكافأتك من الكاشير.'
            : `أختامك ${o.stamps} من ${o.goal}. يُضاف ختم عند استلام كل طلب.`}</p>
        </>}
        {live && !o.mine && <p className="hint">هذه الصفحة لمتابعة الحالة. الأختام لصاحب الطلب الذي مسح الرمز أولًا.</p>}
      </div>
    </main>
  )
}

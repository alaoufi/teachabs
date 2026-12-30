'use client'
import { useState } from 'react'
import { api } from '../client'

export default function Setup() {
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    try { await api('/api/setup', Object.fromEntries(new FormData(e.currentTarget))); setDone(true) }
    catch (err) { setError((err as Error).message) }
  }
  if (done) return <div className="form"><h1>تم حفظ المحل</h1><a className="btn" href="/login">دخول المحل</a></div>
  return (
    <form className="form" method="post" onSubmit={submit}>
      <h1>إضافة محل</h1>
      <p>إذا كتبت رمز محل موجود، تتحدث بياناته وكلمة مروره.</p>
      <label>مفتاح الإدارة<input name="key" type="password" dir="ltr" autoComplete="off" required /></label>
      <label>اسم المحل<input name="name" maxLength={60} required /></label>
      <label>رمز المحل<small>للدخول، بالإنجليزي مثل qahwa-1</small>
        <input name="slug" dir="ltr" autoCapitalize="none" pattern="[A-Za-z0-9\-]{2,60}" required /></label>
      <label>كلمة مرور المحل<small>8 أحرف على الأقل</small>
        <input name="password" type="password" dir="ltr" minLength={8} autoComplete="new-password" required /></label>
      <label>ساعة بداية اليوم<small>عندها يعود الترقيم إلى 1 (5 تعني 5 فجرًا)</small>
        <input name="dayStart" type="number" min={0} max={23} defaultValue={5} required /></label>
      <label>عدد الأختام للمكافأة<input name="goal" type="number" min={1} max={100} defaultValue={10} required /></label>
      <label>دقائق حتى يُعد الطلب متأخرًا<input name="late" type="number" min={1} max={600} defaultValue={15} required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn">حفظ المحل</button>
    </form>
  )
}

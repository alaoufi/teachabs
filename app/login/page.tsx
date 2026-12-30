'use client'
import { useState } from 'react'
import { api } from '../client'

export default function Login() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api('/api/login', Object.fromEntries(new FormData(e.currentTarget)))
      location.href = '/shop'
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <form className="form" method="post" onSubmit={submit}>
      <h1>دخول المحل</h1>
      <label>رمز المحل<input name="slug" dir="ltr" autoCapitalize="none" autoComplete="username" required /></label>
      <label>كلمة المرور<input name="password" type="password" dir="ltr" autoComplete="current-password" required /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>دخول</button>
    </form>
  )
}

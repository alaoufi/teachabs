export const appUrl = () => (process.env.APP_URL ?? '').replace(/\/$/, '')

/** محفظة Google تظهر للعميل فقط إذا اكتملت مفاتيحها */
export const googleEnabled = () =>
  !!(appUrl() && process.env.GOOGLE_WALLET_ISSUER_ID && process.env.GOOGLE_WALLET_SERVICE_ACCOUNT)

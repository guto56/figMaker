// Limites e preços atuais (o dono muda no painel). O site mostra estes valores nos textos.
import { useEffect, useState } from 'react'

export type Settings = { dailyLimit: number; groupFree: number; groupDaily: number; prices: { day: number; week: number; month: number; group: number } }
const DEF: Settings = { dailyLimit: 2, groupFree: 2, groupDaily: 150, prices: { day: 0.99, week: 2.49, month: 4.9, group: 9.9 } }
let cur = DEF
let req: Promise<Settings> | null = null
const load = () =>
  (req ??= fetch('/api/prices')
    .then((r) => (r.ok ? r.json() : DEF))
    .then((d: Settings) => (cur = { ...DEF, ...d, prices: { ...DEF.prices, ...(d?.prices ?? {}) } }))
    .catch(() => DEF))

export function useSettings() {
  const [s, setS] = useState(cur)
  useEffect(() => {
    let on = true
    load().then((v) => on && setS(v))
    return () => {
      on = false
    }
  }, [])
  return s
}
export const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
/** Troca {LIMIT}, {GFREE}, {GDAILY}, {DAY}, {WEEK}, {MONTH}, {GROUP} pelos valores atuais. */
export const fill = (t: string, s: Settings) =>
  t
    .replaceAll('{LIMIT}', String(s.dailyLimit))
    .replaceAll('{GFREE}', String(s.groupFree))
    .replaceAll('{GDAILY}', String(s.groupDaily))
    .replaceAll('{DAY}', brl(s.prices.day))
    .replaceAll('{WEEK}', brl(s.prices.week))
    .replaceAll('{MONTH}', brl(s.prices.month))
    .replaceAll('{GROUP}', brl(s.prices.group))
export function useFill() {
  const s = useSettings()
  return (t: string) => fill(t, s)
}

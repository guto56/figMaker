import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

// Painel do dono: caminho disfarçado, fora do menu, sem indexação; a senha fica só nesta aba (some ao fechar).
const API = '/api/lq7'
const KEY = 'lq7k'
const POLL = 20_000 // atualização sozinha: só com a aba visível, sem pedidos sobrepostos, recua quando falha
const MAX_BACKOFF = 5 * 60_000

type Hb = { at: number; connected: boolean; since: number; version?: string; updateError?: string; broadcast?: { id: string; sent: number; failed: number; done: boolean; running: boolean }; selftest?: { at: number; fails: string[] }; stats?: { lastNumber?: number; today?: { people: number }; owners?: string[]; usage?: Record<string, Partial<Record<'private' | 'group' | 'site', number>>> } }
type State = {
  now: number
  hb: Hb | null
  unlimited: string[]
  ignored: string[]
  testing: string[]
  config: { dailyLimit?: number; groupFree?: number; groupDaily?: number }
  settings?: { prices: { day: number; week: number; month: number; group: number } }
  paid: Record<string, number>
  groups: Record<string, number>
  trials?: Record<string, number>
  siteDownloads?: Record<string, number>
  groupInfo: { at: number; list: { id: string; name: string; size: number }[] } | null
  payments: { user: string; plan: string; amount: number; at: number; group?: string }[]
  broadcast: { id: string; text: string; total: number } | null
  contacts: number
  contactsAll?: number | null
  updateQueued: boolean
}
type Act = (body: Record<string, unknown>, ok?: string) => Promise<Record<string, unknown> | null>
type Ask = (text: string, opts?: { danger?: boolean; yes?: string }) => Promise<boolean>

const TABS = ['Status', 'Números', 'Grupos', 'Pagamentos', 'Aviso', 'Ajustes'] as const
type Tab = (typeof TABS)[number]
const TEST_PLANS = new Set(['test', 'grouptest'])
const PLAN_NAME: Record<string, string> = { day: '1 dia', week: '7 dias', month: '30 dias', group: 'Grupo 30 dias', test: 'Teste', grouptest: 'Teste grupo' }

/* ---------- formatos ---------- */
const fmt = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const ago = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 172800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} dias`
}
const left = (ms: number) => {
  const d = (ms - Date.now()) / 86400_000
  return d <= 0 ? 'vencido' : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${Math.round(d)} dias`
}
const digits = (v: string) => v.replace(/\D/g, '')
const phone = (n: string) => {
  const d = digits(n)
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d.length === 9 || d.length === 8 ? `…${d.slice(0, -4)}-${d.slice(-4)}` : d
}
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const withDdi = (v: string) => {
  const d = digits(v)
  return d.length === 10 || d.length === 11 ? `55${d}` : d
}
/** Mesmo número com ou sem 55 / 9: compara pelos 8 últimos dígitos. */
const same = (a: string, b: string) => {
  const x = digits(a)
  const y = digits(b)
  return x === y || (x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8))
}
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/* ---------- animação de número ---------- */
function useCountUp(target: number, ms = 700) {
  const [v, setV] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    if (reduced() || from.current === target) {
      from.current = target
      setV(target)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      const e = 1 - Math.pow(1 - k, 3)
      setV(a + (target - a) * e)
      if (k < 1) raf = requestAnimationFrame(step)
      else from.current = target
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      from.current = target
    }
  }, [target, ms])
  return v
}
function Num({ value, money }: { value: number; money?: boolean }) {
  const v = useCountUp(value)
  return <>{money ? brl(v) : Math.round(v).toLocaleString('pt-BR')}</>
}
/** Pisca de leve quando o valor muda numa atualização. */
function Flash({ value, children, className = '' }: { value: unknown; children: React.ReactNode; className?: string }) {
  const [k, setK] = useState(0)
  const first = useRef(true)
  const key = JSON.stringify(value)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setK((x) => x + 1)
  }, [key])
  return <span key={k} className={`${k ? 'flash' : ''} -mx-1 rounded-md px-1 ${className}`}>{children}</span>
}

/* ---------- ícones ---------- */
const Icon = ({ d, className = 'h-4 w-4' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d={d} /></svg>
)
const I = {
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  close: 'M18 6 6 18M6 6l12 12',
  chevron: 'm9 18 6-6-6-6',
  plus: 'M12 5v14M5 12h14',
}

export default function Lq() {
  const [key, setKey] = useState(() => {
    try {
      localStorage.removeItem(KEY) // versão antiga guardava para sempre
      return sessionStorage.getItem(KEY) || ''
    } catch {
      return ''
    }
  })
  const [st, setSt] = useState<State | null>(null)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState<{ text: string; bad?: boolean; id: number } | null>(null)
  const [tab, setTab] = useState<Tab>('Status')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [lastOk, setLastOk] = useState(0)
  const [offline, setOffline] = useState(false)
  const [, tick] = useState(0)
  const [confirmBox, setConfirmBox] = useState<{ text: string; danger?: boolean; yes?: string; resolve: (v: boolean) => void } | null>(null)
  const inflight = useRef<AbortController | null>(null)
  const lastJson = useRef('')

  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow, noarchive'
    document.head.appendChild(meta)
    document.title = '·'
    return () => meta.remove()
  }, [])

  const logout = useCallback(() => {
    try {
      sessionStorage.removeItem(KEY)
    } catch {
      /* sem armazenamento */
    }
    inflight.current?.abort()
    setKey('')
    setSt(null)
    lastJson.current = ''
  }, [])

  /** Busca o estado; devolve true se deu certo. Nunca deixa dois pedidos ao mesmo tempo. */
  const load = useCallback(async (k: string): Promise<boolean> => {
    if (!k) return false
    inflight.current?.abort()
    const ctrl = new AbortController()
    inflight.current = ctrl
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, 15_000)
    setLoading(true)
    try {
      const r = await fetch(`${API}/state`, { headers: { authorization: `Bearer ${k}` }, signal: ctrl.signal, cache: 'no-store' })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setErr(d.error || 'Erro.')
        if (r.status === 401) logout()
        return r.status !== 429 && r.status < 500
      }
      const text = await r.text()
      // só redesenha se algo mudou
      if (text !== lastJson.current) {
        lastJson.current = text
        setSt(JSON.parse(text))
      }
      setErr('')
      setOffline(false)
      setLastOk(Date.now())
      return true
    } catch {
      // cancelado por um pedido mais novo não é erro; demora ou queda de rede é
      if (!ctrl.signal.aborted || timedOut) setOffline(true)
      return false
    } finally {
      clearTimeout(timer)
      if (inflight.current === ctrl) {
        inflight.current = null
        setLoading(false)
      }
    }
  }, [logout])

  // atualização sozinha: 20 s com a aba aberta, para quando escondida, recua até 5 min se falhar
  useEffect(() => {
    if (!key) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let fails = 0
    let alive = true
    const schedule = () => {
      clearTimeout(timer)
      if (alive) timer = setTimeout(run, Math.min(MAX_BACKOFF, POLL * 2 ** fails))
    }
    const run = async () => {
      if (document.hidden || !navigator.onLine) return schedule()
      fails = (await load(key)) ? 0 : fails + 1
      schedule()
    }
    const wake = () => {
      if (!document.hidden && navigator.onLine) {
        fails = 0
        run()
      }
    }
    run()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      alive = false
      clearTimeout(timer)
      inflight.current?.abort()
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
    }
  }, [key, load])

  // relógio dos "há Xs" (barato: só re-renderiza)
  useEffect(() => {
    const t = setInterval(() => !document.hidden && tick((x) => x + 1), 5000)
    return () => clearInterval(t)
  }, [])

  const say = (text: string, bad?: boolean) => setToast({ text, bad, id: Date.now() })
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  const act: Act = async (body, ok) => {
    setBusy(true)
    const r = await fetch(`${API}/act`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    if (!r || !r.ok) {
      say(d.error || 'Não deu certo.', true)
      if (r?.status === 401) logout()
      return null
    }
    say(ok || 'Feito.')
    load(key)
    return d
  }
  const ask: Ask = (text, opts) => new Promise((resolve) => setConfirmBox({ text, ...opts, resolve }))

  if (!key || !st) {
    return (
      <Login
        err={err}
        loading={!!key && !err}
        onKey={(k) => {
          setErr('')
          setKey(k)
          try {
            sessionStorage.setItem(KEY, k)
          } catch {
            /* sem armazenamento */
          }
        }}
      />
    )
  }

  const stale = Date.now() - lastOk > 90_000

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-1 py-2 pr-3">
          <Tabs tab={tab} setTab={setTab} />
          <button className={`btn-ghost h-10 w-10 shrink-0 p-0 ${offline || stale ? 'text-amber-600' : ''}`} aria-label={offline ? 'Sem conexão · atualizar agora' : 'Atualizar agora'} onClick={() => load(key)}>
            <Icon d={I.refresh} className={`h-[18px] w-[18px] ${loading ? 'spin' : ''}`} />
          </button>
          <button className="btn-ghost h-10 w-10 shrink-0 p-0" aria-label="Sair" onClick={logout}>
            <Icon d={I.out} className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      <main key={tab} className="mx-auto max-w-3xl space-y-4 px-4 pb-28 pt-4">
        {tab === 'Status' && <StatusTab st={st} act={act} ask={ask} busy={busy} apiKey={key} />}
        {tab === 'Números' && <NumbersTab st={st} act={act} ask={ask} busy={busy} />}
        {tab === 'Grupos' && <GroupsTab st={st} act={act} ask={ask} busy={busy} />}
        {tab === 'Pagamentos' && <PaymentsTab st={st} />}
        {tab === 'Aviso' && <BroadcastTab st={st} act={act} ask={ask} busy={busy} />}
        {tab === 'Ajustes' && <ConfigTab st={st} act={act} busy={busy} />}
      </main>

      {toast && (
        <div key={toast.id} role="status" className={`toast-in fixed bottom-6 left-1/2 z-50 -translate-x-1/2 flex max-w-[90vw] items-center gap-2 rounded-full px-4 py-2.5 text-sm text-white shadow-lg ${toast.bad ? 'bg-red-600' : 'bg-ink'}`}>
          <span aria-hidden="true">{toast.bad ? '⚠️' : '✓'}</span>
          {toast.text}
        </div>
      )}
      {confirmBox && (
        <Sheet onClose={() => { confirmBox.resolve(false); setConfirmBox(null) }} title="Confirmar">
          <p className="text-[15px]">{confirmBox.text}</p>
          <div className="mt-5 flex gap-2">
            <button className="btn-soft flex-1" onClick={() => { confirmBox.resolve(false); setConfirmBox(null) }}>Cancelar</button>
            <button autoFocus className={`btn flex-1 text-white ${confirmBox.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-ink hover:bg-accent'}`} onClick={() => { confirmBox.resolve(true); setConfirmBox(null) }}>{confirmBox.yes || 'Confirmar'}</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

/* ---------- abas com indicador deslizante ---------- */
function Tabs({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [pill, setPill] = useState({ left: 0, width: 0 })
  useLayoutEffect(() => {
    const el = refs.current[tab]
    if (!el) return
    setPill({ left: el.offsetLeft, width: el.offsetWidth })
    el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced() ? 'auto' : 'smooth' })
  }, [tab])
  return (
    <nav className="min-w-0 flex-1 overflow-x-auto pl-4 pr-1 [scrollbar-width:none]" aria-label="Seções">
      <div className="relative flex w-max gap-1 rounded-full bg-surface p-1">
        <span className="absolute bottom-1 top-1 rounded-full bg-ink shadow-sm transition-all duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none" style={{ left: pill.left, width: pill.width }} aria-hidden="true" />
        {TABS.map((t) => (
          <button
            key={t}
            ref={(el) => { refs.current[t] = el }}
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`relative z-10 min-h-9 rounded-full px-3.5 text-sm transition-colors duration-200 ${tab === t ? 'text-paper' : 'text-muted hover:text-ink'}`}
          >
            {t}
          </button>
        ))}
      </div>
    </nav>
  )
}

/* ---------- peças ---------- */
function Login({ onKey, err, loading }: { onKey: (k: string) => void; err: string; loading: boolean }) {
  const [v, setV] = useState('')
  return (
    <div className="mx-auto flex min-h-[85vh] max-w-sm flex-col justify-center px-4">
      <div className="enter panel p-6">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-ink text-xl text-paper">·</div>
        <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) onKey(v.trim()) }} className="space-y-3">
          <input key={err} className={`field ${err ? 'shake ring-red-500' : ''}`} type="password" autoComplete="current-password" placeholder="Senha" value={v} onChange={(e) => setV(e.target.value)} aria-label="Senha" autoFocus />
          <button className="btn-main w-full" disabled={!v.trim() || loading}>
            {loading ? <Icon d={I.refresh} className="spin h-4 w-4" /> : 'Entrar'}
          </button>
          {err && <p className="fade-in text-sm text-red-600">{err}</p>}
        </form>
      </div>
    </div>
  )
}

function Card({ title, children, right, i = 0, className = '' }: { title?: string; children: React.ReactNode; right?: React.ReactNode; i?: number; className?: string }) {
  return (
    <section className={`pop-in panel p-4 ${className}`} style={{ animationDelay: `${i * 60}ms` }}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-lg">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

function Stat({ label, value, i = 0, tone }: { label: string; value: React.ReactNode; i?: number; tone?: 'green' | 'accent' }) {
  return (
    <div className="pop-in rounded-2xl bg-surface/70 px-3.5 py-3" style={{ animationDelay: `${80 + i * 45}ms` }}>
      <div className="text-xs text-muted">{label}</div>
      <div className={`mt-1 text-[22px] leading-tight tabular-nums ${tone === 'green' ? 'text-green-700' : tone === 'accent' ? 'text-accent' : ''}`}>{value}</div>
    </div>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // só ao abrir: as atualizações sozinhas não roubam o foco nem mexem na rolagem
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    document.addEventListener('keydown', onKey)
    const o = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    box.current?.querySelector<HTMLElement>('[autofocus],button,input')?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = o
      prev?.focus?.()
    }
  }, [])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="backdrop-in absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={box} className="sheet-up relative max-h-[88vh] w-full overflow-y-auto rounded-t-[28px] bg-paper p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-[28px]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-xl">{title}</h2>
          <button className="btn-ghost h-9 w-9 p-0" aria-label="Fechar" onClick={onClose}><Icon d={I.close} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 py-3 text-left transition-opacity disabled:opacity-50">
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 ${on ? 'bg-green-600' : 'bg-line'}`}>
        <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] motion-reduce:transition-none ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

const TAG_STYLE: Record<string, string> = {
  Dono: 'bg-ink text-paper',
  'Sem limite': 'bg-green-100 text-green-800',
  Teste: 'bg-amber-100 text-amber-800',
  Pago: 'bg-blue-100 text-blue-800',
  Bloqueado: 'bg-red-100 text-red-700',
}
const Tag = ({ t, extra }: { t: string; extra?: string }) => <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs ${TAG_STYLE[t] || 'bg-surface'}`}>{t}{extra ? ` · ${extra}` : ''}</span>

/* ---------- Status ---------- */
function StatusTab({ st, act, ask, busy, apiKey }: { st: State; act: Act; ask: Ask; busy: boolean; apiKey: string }) {
  const hb = st.hb
  const online = !!hb && hb.connected && Date.now() - hb.at < 3 * 60_000
  const [logs, setLogs] = useState('')
  const [logBusy, setLogBusy] = useState(false)
  const [since, setSince] = useState('-30min')
  const income = st.payments.filter((p) => !TEST_PLANS.has(p.plan)).reduce((a, p) => a + p.amount, 0)
  const getLogs = async () => {
    setLogBusy(true)
    setLogs('')
    const asked = await act({ op: 'bot.logs', since }, 'Logs pedidos ao robô.')
    if (asked) {
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 10_000))
        const r = await fetch(`${API}/logs`, { headers: { authorization: `Bearer ${apiKey}` } }).catch(() => null)
        const d = r && r.ok ? await r.json() : null
        if (d?.text && d.at > Date.now() - 120_000) {
          setLogs(d.text)
          break
        }
        if (i === 11) setLogs('Os logs não chegaram. Tente de novo.')
      }
    }
    setLogBusy(false)
  }
  const b = hb?.broadcast
  return (
    <>
      <Card
        i={0}
        title="Robô"
        right={
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${online ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${online ? 'live-dot bg-green-600' : 'bg-red-600'}`} />
            {online ? 'online' : 'fora do ar'}
          </span>
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat i={0} label="Pessoas hoje (privado)" value={<Num value={hb?.stats?.today?.people ?? 0} />} tone="accent" />
          <Stat i={1} label="Figurinhas feitas" value={<Num value={hb?.stats?.lastNumber ?? 0} />} />
          <Stat i={2} label="Contatos" value={<Num value={st.contactsAll || st.contacts} />} />
          <Stat i={3} label="Recebido" value={<Num value={income} money />} tone="green" />
          <Stat i={4} label="Pagos ativos" value={<Num value={Object.values(st.paid).filter((v) => v > Date.now()).length} />} />
          <Stat i={5} label="Grupos pagos" value={<Num value={Object.entries(st.groups).filter(([g, v]) => v > Date.now() && st.trials?.[g] !== v).length} />} />
          <Stat i={6} label="Versão" value={<span className="mono text-base">{hb?.version || '—'}</span>} />
          <Stat i={7} label="Último sinal" value={<span className="text-base">{hb ? `há ${ago(hb.at)}` : '—'}</span>} />
        </div>
        {hb?.updateError && <p className="fade-in mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">Erro na atualização: {hb.updateError}</p>}
        {!!hb?.selftest?.fails?.length && <p className="fade-in mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">Autoteste: {hb.selftest.fails.join(' · ')}</p>}
        {b && !b.done && (
          <div className="fade-in mt-4 rounded-2xl bg-surface/70 p-3">
            <div className="flex justify-between text-sm"><span>Aviso {b.running ? 'enviando' : 'parado'}</span><span className="tabular-nums">{b.sent}/{st.broadcast?.total ?? '?'}</span></div>
            <Progress value={b.sent} total={st.broadcast?.total || 1} running={b.running} />
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-soft" disabled={busy || st.updateQueued} onClick={async () => (await ask('Atualizar o robô? Ele reinicia por alguns segundos.', { yes: 'Atualizar' })) && act({ op: 'bot.update' }, 'O robô reinicia em até 1 minuto.')}>
            {st.updateQueued ? <><Icon d={I.refresh} className="spin h-4 w-4" />Na fila</> : 'Atualizar robô'}
          </button>
          <button className="btn-soft" disabled={busy} onClick={() => act({ op: 'contacts.refresh' }, 'Contatos pedidos ao robô.')}>Recarregar contatos</button>
        </div>
      </Card>
      <UsageCard st={st} />
      <Card i={2} title="Logs">
        <div className="flex gap-2">
          <select className="field max-w-44" value={since} onChange={(e) => setSince(e.target.value)} aria-label="Período">
            {['-10min', '-30min', '-60min', '-3h', '-12h'].map((s) => <option key={s} value={s}>{s.replace('-', 'últimos ')}</option>)}
          </select>
          <button className="btn-main" disabled={busy || logBusy} onClick={getLogs}>
            {logBusy ? <><Icon d={I.refresh} className="spin h-4 w-4" />Esperando…</> : 'Ver logs'}
          </button>
        </div>
        {logBusy && !logs && <div className="skeleton mt-3 h-24 rounded-xl" />}
        {logs && <pre className="fade-in mono mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl bg-ink p-3 text-[11px] leading-snug text-green-200">{logs}</pre>}
      </Card>
    </>
  )
}

function Progress({ value, total, running }: { value: number; total: number; running?: boolean }) {
  const pct = Math.min(100, Math.round((value / Math.max(1, total)) * 100))
  return (
    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line/70" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`relative h-full overflow-hidden rounded-full bg-accent transition-[width] duration-700 ease-out motion-reduce:transition-none`} style={{ width: `${pct}%` }}>
        {running && <span className="skeleton absolute inset-0 opacity-40 mix-blend-overlay" />}
      </div>
    </div>
  )
}

/* ---------- Números ---------- */
type Person = { n: string; owner: boolean; unlimited?: string; testing?: string; ignored?: string; paid?: [string, number] }
const FILTERS = ['Todos', 'Sem limite', 'Teste', 'Pagos', 'Bloqueados'] as const

function people(st: State): Person[] {
  const owners = st.hb?.stats?.owners ?? []
  const all: Person[] = []
  const get = (n: string) => {
    let p = all.find((x) => same(x.n, n))
    if (!p) {
      p = { n, owner: false }
      all.push(p)
    } else if (digits(n).length > digits(p.n).length) p.n = n
    return p
  }
  owners.forEach((n) => (get(n).owner = true))
  st.unlimited.forEach((n) => (get(n).unlimited = n))
  st.testing.forEach((n) => (get(n).testing = n))
  st.ignored.forEach((n) => (get(n).ignored = n))
  Object.entries(st.paid).forEach(([n, v]) => v > Date.now() && (get(n).paid = [n, v]))
  return all
}

function NumbersTab({ st, act, ask, busy }: { st: State; act: Act; ask: Ask; busy: boolean }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Todos')
  const [open, setOpen] = useState<string | null>(null)
  const list = useMemo(() => people(st), [st])
  const count = (f: (typeof FILTERS)[number]) => list.filter((p) => match(p, f)).length
  const shown = list.filter((p) => match(p, filter) && (!digits(q) || digits(p.n).includes(digits(q)) || same(p.n, q)))
  const typed = withDdi(q)
  const canOpen = digits(q).length >= 8
  return (
    <>
      <Card i={0}>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (canOpen) setOpen(typed) }}>
          <label className="relative flex-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"><Icon d={I.search} /></span>
            <input className="field pl-10" inputMode="tel" placeholder="Buscar ou digitar número" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Número" />
          </label>
          <button className="btn-main shrink-0" disabled={!canOpen}>Abrir</button>
        </form>
        <p className="mt-2 text-xs text-muted">Digite com DDD e toque em Abrir para escolher o que fazer com o número.</p>
        <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {FILTERS.map((f) => (
            <button key={f} className="chip shrink-0" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f} <span className="tabular-nums opacity-60">{f === 'Todos' ? list.length : count(f)}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card i={1} className="p-2">
        <ul>
          {shown.map((p, i) => (
            <li key={p.n} className="pop-in" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
              <button onClick={() => setOpen(p.n)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-surface/60 active:scale-[.99]">
                <Avatar seed={p.n} label={digits(p.n).slice(-2)} />
                <span className="min-w-0 flex-1">
                  <span className="block tabular-nums">{phone(p.n)}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {p.owner && <Tag t="Dono" />}
                    {p.unlimited && <Tag t="Sem limite" />}
                    {p.testing && <Tag t="Teste" />}
                    {p.paid && <Tag t="Pago" extra={left(p.paid[1])} />}
                    {p.ignored && <Tag t="Bloqueado" />}
                  </span>
                </span>
                <Icon d={I.chevron} className="h-4 w-4 text-muted" />
              </button>
            </li>
          ))}
          {!shown.length && (
            <li className="px-3 py-8 text-center text-sm text-muted">
              {canOpen ? <button className="btn-soft" onClick={() => setOpen(typed)}><Icon d={I.plus} />Abrir {phone(typed)}</button> : 'Nenhum número aqui.'}
            </li>
          )}
        </ul>
      </Card>
      {open && <NumberSheet n={open} st={st} act={act} ask={ask} busy={busy} onClose={() => setOpen(null)} />}
    </>
  )
}
const match = (p: Person, f: (typeof FILTERS)[number]) =>
  f === 'Todos' || (f === 'Sem limite' && (p.unlimited || p.owner)) || (f === 'Teste' && p.testing) || (f === 'Pagos' && p.paid) || (f === 'Bloqueados' && p.ignored)

function Avatar({ seed, label }: { seed: string; label: string }) {
  const h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white" style={{ background: `hsl(${h} 45% 45%)` }} aria-hidden="true">{label}</span>
}

function NumberSheet({ n, st, act, ask, busy, onClose }: { n: string; st: State; act: Act; ask: Ask; busy: boolean; onClose: () => void }) {
  const p = people(st).find((x) => same(x.n, n)) ?? { n, owner: false }
  const target = (stored?: string) => stored ?? withDdi(n)
  const toggle = (on: boolean, kind: 'unlimited' | 'testing' | 'ignored', stored: string | undefined, msgOn: string, msgOff: string) =>
    act({ op: `${kind}.${on ? 'add' : 'remove'}`, n: target(stored) }, on ? msgOn : msgOff)
  return (
    <Sheet title={phone(n)} onClose={onClose}>
      <p className="-mt-2 mb-2 text-sm text-muted">
        {p.owner ? 'Dono do robô.' : p.unlimited || p.paid ? 'Sem limite agora.' : p.ignored ? 'Ignorado pelo robô.' : `Normal: ${st.config.dailyLimit ?? 2} grátis por dia.`}
      </p>
      <div className="divide-y divide-line">
        <Switch
          label="Sem limite"
          hint={p.owner ? 'Dono: sempre sem limite (fixo no servidor).' : 'Faz figurinhas à vontade, no privado e nos grupos.'}
          on={p.owner || !!p.unlimited}
          disabled={busy || p.owner}
          onChange={(on) => toggle(on, 'unlimited', p.unlimited, 'Agora sem limite.', 'Voltou ao normal.')}
        />
        <Switch
          label="Modo teste"
          hint="Passa a ter o limite grátis, mesmo sendo dono. A contagem de hoje zera."
          on={!!p.testing}
          disabled={busy}
          onChange={(on) => toggle(on, 'testing', p.testing, 'Modo teste ligado.', 'Modo teste desligado.')}
        />
        <Switch
          label="Bloqueado"
          hint="O robô ignora por completo."
          on={!!p.ignored}
          disabled={busy || p.owner}
          onChange={async (on) => (!on || (await ask(`Bloquear ${phone(n)}? O robô vai ignorar esse número.`, { danger: true, yes: 'Bloquear' }))) && toggle(on, 'ignored', p.ignored, 'Bloqueado.', 'Desbloqueado.')}
        />
      </div>
      <div className="mt-4 rounded-2xl bg-surface/70 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">Plano pago</span>
          {p.paid ? <span className="text-sm text-green-700">{left(p.paid[1])} · até {fmt(p.paid[1])}</span> : <span className="text-sm text-muted">sem plano</span>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[1, 7, 30, 365].map((d) => (
            <button key={d} className="btn-soft min-h-9 px-3.5 text-sm" disabled={busy} onClick={() => act({ op: 'paid.grant', n: p.paid?.[0] ?? withDdi(n), days: d }, `+${d} dia${d > 1 ? 's' : ''} sem limite.`)}>+{d}d</button>
          ))}
          {p.paid && <button className="btn-ghost min-h-9 text-sm text-red-600" disabled={busy} onClick={async () => (await ask(`Encerrar o plano de ${phone(n)}?`, { danger: true, yes: 'Encerrar' })) && act({ op: 'paid.grant', n: p.paid![0], days: 0 }, 'Plano encerrado.')}>Encerrar</button>}
        </div>
      </div>
      <a className="btn-soft mt-4 w-full" href={`https://wa.me/${withDdi(n)}`} target="_blank" rel="noreferrer">Abrir conversa no WhatsApp</a>
    </Sheet>
  )
}

/* ---------- Grupos ---------- */
function GroupsTab({ st, act, ask, busy }: { st: State; act: Act; ask: Ask; busy: boolean }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const rows = useMemo(() => {
    const info = new Map((st.groupInfo?.list ?? []).map((g) => [g.id, g]))
    // só os grupos em que o robô está agora (a lista vem dele)
    const ids = new Set(st.groupInfo ? info.keys() : [])
    return [...ids]
      .map((id) => ({ id, name: info.get(id)?.name || '(grupo sem nome)', size: info.get(id)?.size ?? 0, until: st.groups[id] || 0, inside: info.has(id), trial: !!st.trials?.[id] && st.trials[id] === st.groups[id] }))
      .sort((a, b) => Number(b.until > Date.now()) - Number(a.until > Date.now()) || b.size - a.size)
  }, [st])
  const shown = rows.filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase()))
  const g = rows.find((x) => x.id === open)
  const paidN = rows.filter((x) => x.until > Date.now() && !x.trial).length
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat i={0} label="Grupos" value={<Num value={rows.filter((x) => x.inside).length} />} />
        <Stat i={1} label="Pagos" value={<Num value={paidN} />} tone="green" />
        <Stat i={2} label="Pessoas" value={<Num value={rows.reduce((a, x) => a + x.size, 0)} />} />
      </div>
      <Card i={1} className="p-2">
        <div className="p-2">
          <label className="relative block">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"><Icon d={I.search} /></span>
            <input className="field pl-10" placeholder="Buscar grupo" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar grupo" />
          </label>
          <p className="mt-2 text-xs text-muted">{st.groupInfo ? `Lista do robô de há ${ago(st.groupInfo.at)} (atualiza a cada 10 min).` : 'A lista com nomes chega em até 10 minutos.'}</p>
        </div>
        <ul>
          {shown.map((x, i) => {
            const active = x.until > Date.now()
            return (
              <li key={x.id} className="pop-in" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                <button onClick={() => setOpen(x.id)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-surface/60 active:scale-[.99]">
                  <Avatar seed={x.id} label={(x.name.match(/\p{L}|\p{N}/u)?.[0] || '#').toUpperCase()} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{x.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-muted">
                      {x.inside && <span>{x.size} pessoas ·</span>}
                      {active ? (x.trial ? <Tag t="Teste" extra={`1º dia grátis · ${left(x.until)}`} /> : <Tag t="Pago" extra={left(x.until)} />) : x.until ? <span>{x.trial ? 'dia grátis acabou' : `venceu ${fmt(x.until)}`}</span> : <span>grátis</span>}
                    </span>
                  </span>
                  <Icon d={I.chevron} className="h-4 w-4 text-muted" />
                </button>
              </li>
            )
          })}
          {!shown.length && <li className="px-3 py-8 text-center text-sm text-muted">Nenhum grupo.</li>}
        </ul>
      </Card>
      {g && (
        <Sheet title={g.name} onClose={() => setOpen(null)}>
          <p className="text-sm text-muted">{g.inside ? `${g.size} pessoas · ` : ''}{g.until > Date.now() ? `${g.trial ? '1º dia grátis' : 'pago'} até ${fmt(g.until)} (${left(g.until)})` : `sem plano: ${st.config.groupFree ?? 2} grátis por pessoa por dia`}</p>
          <div className="mt-4 rounded-2xl bg-surface/70 p-3.5">
            <span className="font-medium">Liberar todos sem limite</span>
            <div className="mt-3 flex flex-wrap gap-2">
              {[1, 7, 30, 90].map((d) => (
                <button key={d} className="btn-soft min-h-9 px-3.5 text-sm" disabled={busy} onClick={() => act({ op: 'group.grant', g: g.id, days: d }, `Grupo liberado: +${d} dia${d > 1 ? 's' : ''}.`)}>+{d}d</button>
              ))}
              {g.until > Date.now() && <button className="btn-ghost min-h-9 text-sm text-red-600" disabled={busy} onClick={async () => (await ask(`Encerrar o plano de "${g.name}"?`, { danger: true, yes: 'Encerrar' })) && act({ op: 'group.grant', g: g.id, days: 0 }, 'Plano do grupo encerrado.')}>Encerrar plano</button>}
            </div>
          </div>
          {g.inside && (
            <button className="btn mt-4 w-full bg-red-50 text-red-700 hover:bg-red-100" disabled={busy} onClick={async () => { if (await ask(`O robô vai SAIR de "${g.name}". Continuar?`, { danger: true, yes: 'Sair do grupo' })) { await act({ op: 'group.leave', g: g.id }, 'O robô sai do grupo em até 1 minuto.'); setOpen(null) } }}>
              Robô sair do grupo
            </button>
          )}
        </Sheet>
      )}
    </>
  )
}

/* ---------- Pagamentos ---------- */
function PaymentsTab({ st }: { st: State }) {
  const real = st.payments.filter((p) => !TEST_PLANS.has(p.plan))
  const now = new Date()
  const thisMonth = real.filter((p) => { const d = new Date(p.at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() })
  // últimos 14 dias
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now)
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - (13 - i))
    const end = d.getTime() + 86400_000
    return { d, v: real.filter((p) => p.at >= d.getTime() && p.at < end).reduce((a, p) => a + p.amount, 0) }
  })
  const max = Math.max(...days.map((x) => x.v), 0.01)
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat i={0} label="Total" value={<Num value={real.reduce((a, p) => a + p.amount, 0)} money />} tone="green" />
        <Stat i={1} label="Este mês" value={<Num value={thisMonth.reduce((a, p) => a + p.amount, 0)} money />} />
        <Stat i={2} label="Vendas" value={<Num value={real.length} />} />
      </div>
      <Card i={1} title="Últimos 14 dias">
        <div className="flex h-28 items-end gap-1" role="img" aria-label="Recebido por dia nos últimos 14 dias">
          {days.map((x, i) => (
            <div key={i} className="flex h-full flex-1 flex-col justify-end" title={`${x.d.toLocaleDateString('pt-BR')}: ${brl(x.v)}`}>
              <div className="bar-grow w-full rounded-t-md bg-accent/85" style={{ height: `${Math.max(x.v ? 6 : 2, (x.v / max) * 100)}%`, animationDelay: `${i * 35}ms`, opacity: x.v ? 1 : 0.25 }} />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted"><span>{days[0].d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span><span>hoje</span></div>
      </Card>
      <Card i={2} title="Pix pagos" className="pb-2">
        <ul className="-mx-2">
          {st.payments.map((p, i) => (
            <li key={`${p.at}-${i}`} className={`pop-in flex items-center gap-3 rounded-2xl px-2 py-2.5 ${TEST_PLANS.has(p.plan) ? 'opacity-45' : ''}`} style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
              <Avatar seed={p.group || p.user} label={p.group ? '👥' : digits(p.user).slice(-2)} />
              <div className="min-w-0 flex-1">
                <div className="tabular-nums">{phone(p.user)}</div>
                <div className="text-sm text-muted">{PLAN_NAME[p.plan] || p.plan} · {fmt(p.at)}</div>
              </div>
              <span className="tabular-nums text-green-700">+{brl(p.amount)}</span>
            </li>
          ))}
          {!st.payments.length && <li className="px-2 py-6 text-center text-sm text-muted">Nenhum ainda.</li>}
        </ul>
      </Card>
    </>
  )
}

/* ---------- Aviso ---------- */
function BroadcastTab({ st, act, ask, busy }: { st: State; act: Act; ask: Ask; busy: boolean }) {
  const b = st.hb?.broadcast
  const job = st.broadcast
  const [text, setText] = useState('')
  const sameJob = b && job && b.id === job.id
  const status = sameJob && b.done ? 'terminado' : sameJob && b.running ? 'enviando' : 'parado'
  return (
    <>
      <Card i={0} title="Aviso atual" right={job && <span className={`rounded-full px-2.5 py-1 text-xs ${status === 'enviando' ? 'bg-green-100 text-green-800' : status === 'terminado' ? 'bg-surface' : 'bg-amber-100 text-amber-800'}`}>{status}</span>}>
        {job ? (
          <>
            <div className="relative rounded-2xl rounded-tl-md bg-[#d9fdd3] p-3 text-[15px] shadow-sm">
              <p className="whitespace-pre-wrap">{job.text.replace('{oi}', 'Oi!')}</p>
            </div>
            {sameJob && (
              <>
                <div className="mt-4 flex justify-between text-sm">
                  <span><Flash value={b.sent}><b className="tabular-nums">{b.sent}</b></Flash> de {job.total} enviados</span>
                  <span className="text-muted">{b.failed} sem WhatsApp</span>
                </div>
                <Progress value={b.sent + b.failed} total={job.total} running={b.running} />
                {b.running && <p className="mt-2 text-xs text-muted">Falta cerca de {(((job.total - b.sent - b.failed) * 45) / 3600).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h (1 a cada 30–60 s).</p>}
              </>
            )}
            {sameJob && !b.done && b.running && <button className="btn-soft mt-4" disabled={busy} onClick={async () => (await ask('Pausar o aviso? Quem já recebeu não recebe de novo.', { yes: 'Pausar' })) && act({ op: 'broadcast.stop' }, 'Aviso pausado.')}>Pausar</button>}
          </>
        ) : <p className="text-sm text-muted">Nenhum aviso.</p>}
      </Card>
      <Card i={1} title="Novo aviso">
        <p className="label mb-3">Vai para todos os {st.contacts} contatos, 1 a cada 30–60 s. <span className="mono">{'{oi}'}</span> vira uma saudação diferente para cada um.</p>
        <textarea className="field min-h-40 py-3" value={text} onChange={(e) => setText(e.target.value)} placeholder={'{oi} ...'} aria-label="Texto do aviso" />
        {text.trim() && (
          <div className="fade-in mt-3">
            <div className="label mb-1.5">Prévia</div>
            <div className="rounded-2xl rounded-tl-md bg-[#d9fdd3] p-3 text-[15px] shadow-sm"><p className="whitespace-pre-wrap">{text.replace('{oi}', 'Oi!')}</p></div>
          </div>
        )}
        <button className="btn-main mt-3" disabled={busy || !text.trim()} onClick={async () => (await ask(`Enviar para ${st.contacts} contatos? Isso substitui o aviso atual.`, { yes: 'Enviar', danger: true })) && act({ op: 'broadcast.send', text }, 'Aviso na fila. Começa em até 1 minuto.').then((d) => d && setText(''))}>Enviar para todos</button>
      </Card>
    </>
  )
}

/* ---------- Ajustes ---------- */
function ConfigTab({ st, act, busy }: { st: State; act: Act; busy: boolean }) {
  const init = { dailyLimit: st.config.dailyLimit ?? 2, groupFree: st.config.groupFree ?? 2, groupDaily: st.config.groupDaily ?? 150 }
  const [c, setC] = useState(init)
  const dirty = c.dailyLimit !== init.dailyLimit || c.groupFree !== init.groupFree || c.groupDaily !== init.groupDaily
  const stepper = (k: keyof typeof c, label: string, hint: string, max: number, step = 1) => (
    <div className="flex items-center justify-between gap-3 py-3">
      <div>
        <div className="font-medium">{label}</div>
        <div className="text-sm text-muted">{hint}</div>
      </div>
      <div className="flex items-center gap-1 rounded-full bg-surface p-1">
        <button className="h-9 w-9 rounded-full text-lg transition active:scale-90 hover:bg-paper" aria-label={`Menos: ${label}`} onClick={() => setC({ ...c, [k]: Math.max(0, c[k] - step) })}>−</button>
        <span key={c[k]} className="pop-in w-12 text-center text-lg tabular-nums">{c[k]}</span>
        <button className="h-9 w-9 rounded-full text-lg transition active:scale-90 hover:bg-paper" aria-label={`Mais: ${label}`} onClick={() => setC({ ...c, [k]: Math.min(max, c[k] + step) })}>+</button>
      </div>
    </div>
  )
  return (
    <>
    <Card i={0} title="Limites">
      <div className="divide-y divide-line">
        {stepper('dailyLimit', 'Grátis no privado', 'Por pessoa, por dia.', 50)}
        {stepper('groupFree', 'Grátis no grupo', 'Por pessoa, por dia, em grupo sem plano.', 50)}
        {stepper('groupDaily', 'Teto do grupo pago', 'Figurinhas por dia, por grupo.', 2000, 10)}
      </div>
      <p className="mt-2 text-xs text-muted">Vale no robô em até 1 minuto e nos textos do site na hora.</p>
      <div className="mt-4 flex gap-2">
        <button className="btn-main" disabled={busy || !dirty} onClick={() => act({ op: 'config.set', ...c }, 'Salvo. Vale em até 1 minuto.')}>Salvar</button>
        {dirty && <button className="btn-ghost fade-in" onClick={() => setC(init)}>Desfazer</button>}
      </div>
    </Card>
    <PricesCard st={st} act={act} busy={busy} />
    </>
  )
}

/* ---------- preços (robô, site e IA usam estes) ---------- */
const PRICE_FIELDS = [
  ['priceDay', 'day', '1 dia sem limite', 'Privado'],
  ['priceWeek', 'week', '7 dias sem limite', 'Privado'],
  ['priceMonth', 'month', '30 dias sem limite', 'Privado'],
  ['priceGroup', 'group', 'Grupo, 30 dias', 'Todos do grupo sem limite'],
] as const
const money = (v: number) => v.toFixed(2).replace('.', ',')
function PricesCard({ st, act, busy }: { st: State; act: Act; busy: boolean }) {
  const cur = st.settings?.prices ?? { day: 0.99, week: 2.49, month: 4.9, group: 9.9 }
  const init = Object.fromEntries(PRICE_FIELDS.map(([, k]) => [k, money(cur[k])])) as Record<(typeof PRICE_FIELDS)[number][1], string>
  const [v, setV] = useState(init)
  const valid = (x: string) => /^\d{1,3}([,.]\d{1,2})?$/.test(x.trim()) && Number(x.replace(',', '.')) >= 0.1
  const dirty = PRICE_FIELDS.some(([, k]) => v[k] !== init[k])
  const ok = PRICE_FIELDS.every(([, k]) => valid(v[k]))
  return (
    <Card i={1} title="Preços">
      <div className="divide-y divide-line">
        {PRICE_FIELDS.map(([, k, label, hint]) => (
          <label key={k} className="flex items-center justify-between gap-3 py-3">
            <span>
              <span className="block font-medium">{label}</span>
              <span className="text-sm text-muted">{hint}</span>
            </span>
            <span className={`flex items-center gap-1 rounded-full bg-surface px-3 ring-1 ${valid(v[k]) ? 'ring-transparent' : 'ring-red-500'}`}>
              <span className="text-muted">R$</span>
              <input inputMode="decimal" className="h-11 w-20 bg-transparent text-right text-lg tabular-nums outline-none" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} aria-label={`Preço: ${label}`} />
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Pix novo já sai com o valor novo. Quem já tem um Pix aberto paga o valor antigo.</p>
      <div className="mt-4 flex gap-2">
        <button className="btn-main" disabled={busy || !dirty || !ok} onClick={() => act({ op: 'config.set', ...Object.fromEntries(PRICE_FIELDS.map(([f, k]) => [f, v[k].trim().replace(',', '.')])) }, 'Preços salvos.')}>Salvar preços</button>
        {dirty && <button className="btn-ghost fade-in" onClick={() => setV(init)}>Desfazer</button>}
      </div>
    </Card>
  )
}

/* ---------- De onde vêm as figurinhas ---------- */
const SOURCES = [
  { k: 'private', label: 'WhatsApp privado', color: '#16a34a' },
  { k: 'group', label: 'Grupos', color: '#2563eb' },
  { k: 'site', label: 'Site → WhatsApp', color: '#c2501b' },
  { k: 'dl', label: 'Baixadas no site', color: '#a16207' },
] as const
type SrcKey = (typeof SOURCES)[number]['k']

function UsageCard({ st }: { st: State }) {
  const [range, setRange] = useState<1 | 7 | 14>(7)
  const days = useMemo(() => {
    const u = st.hb?.stats?.usage ?? {}
    const dl = st.siteDownloads ?? {}
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.now() - (13 - i) * 86400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
      const row = u[d] ?? {}
      return { d, private: row.private ?? 0, group: row.group ?? 0, site: row.site ?? 0, dl: dl[d] ?? 0 } as Record<SrcKey, number> & { d: string }
    })
  }, [st])
  const slice = days.slice(-range)
  const totals = SOURCES.map((s) => ({ ...s, v: slice.reduce((a, x) => a + x[s.k], 0) }))
  const all = totals.reduce((a, x) => a + x.v, 0)
  const ranked = [...totals].sort((a, b) => b.v - a.v)
  const max = Math.max(1, ...days.map((x) => SOURCES.reduce((a, s) => a + x[s.k], 0)))
  return (
    <Card
      i={1}
      title="De onde vêm as figurinhas"
      right={
        <div className="flex rounded-full bg-surface p-0.5 text-xs">
          {([1, 7, 14] as const).map((r) => (
            <button key={r} onClick={() => setRange(r)} aria-pressed={range === r} className={`rounded-full px-2.5 py-1 transition-colors ${range === r ? 'bg-ink text-paper' : 'text-muted'}`}>{r === 1 ? 'hoje' : `${r}d`}</button>
          ))}
        </div>
      }
    >
      <div className="mb-3 flex items-baseline gap-2">
        <span className="text-3xl tabular-nums"><Num value={all} /></span>
        <span className="text-sm text-muted">figurinhas {range === 1 ? 'hoje' : `nos últimos ${range} dias`}</span>
      </div>
      <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-line/60" aria-hidden="true">
        {ranked.map((s) => s.v > 0 && <div key={s.k} className="h-full transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${(s.v / Math.max(1, all)) * 100}%`, background: s.color }} />)}
      </div>
      <ul className="space-y-2.5">
        {ranked.map((s, i) => (
          <li key={s.k} className="pop-in flex items-center gap-3" style={{ animationDelay: `${i * 50}ms` }}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="flex-1 text-[15px]">{s.label}</span>
            <span className="tabular-nums"><Num value={s.v} /></span>
            <span className="w-11 text-right text-sm tabular-nums text-muted">{all ? Math.round((s.v / all) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex h-24 items-end gap-1" role="img" aria-label="Figurinhas por dia e por origem, últimos 14 dias">
        {days.map((x, i) => {
          const tot = SOURCES.reduce((a, s) => a + x[s.k], 0)
          return (
            <div key={x.d} className={`flex h-full flex-1 flex-col justify-end ${i < 14 - range ? 'opacity-35' : ''}`} title={`${x.d.slice(8)}/${x.d.slice(5, 7)}: ${SOURCES.map((s) => `${s.label} ${x[s.k]}`).join(' · ')}`}>
              <div className="bar-grow flex w-full flex-col-reverse overflow-hidden rounded-t-md" style={{ height: `${Math.max(tot ? 4 : 2, (tot / max) * 100)}%`, animationDelay: `${i * 30}ms`, background: tot ? undefined : 'var(--p-line)' }}>
                {SOURCES.map((s) => x[s.k] > 0 && <div key={s.k} style={{ height: `${(x[s.k] / tot) * 100}%`, background: s.color }} />)}
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted"><span>{days[0].d.slice(8)}/{days[0].d.slice(5, 7)}</span><span>hoje</span></div>
      <p className="mt-3 text-xs text-muted">A contagem por origem começou em 09/12.</p>
    </Card>
  )
}

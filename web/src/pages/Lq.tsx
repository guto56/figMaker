import { useCallback, useEffect, useMemo, useState } from 'react'

// Painel do dono: caminho disfarçado, fora do menu, sem indexação; a senha fica só neste aparelho.
const API = '/api/lq7'
const KEY = 'lq7k'

type Hb = { at: number; connected: boolean; since: number; version?: string; updateError?: string; broadcast?: { id: string; sent: number; failed: number; done: boolean; running: boolean }; selftest?: { at: number; fails: string[] }; stats?: { lastNumber?: number; today?: { people: number; made: number }; owners?: string[] } }
type State = {
  now: number
  hb: Hb | null
  unlimited: string[]
  ignored: string[]
  testing: string[]
  config: { dailyLimit?: number; groupFree?: number; groupDaily?: number }
  paid: Record<string, number>
  groups: Record<string, number>
  groupInfo: { at: number; list: { id: string; name: string; size: number }[] } | null
  payments: { user: string; plan: string; amount: number; at: number; group?: string }[]
  broadcast: { id: string; text: string; total: number } | null
  contacts: number
  updateQueued: boolean
}

const TABS = ['Status', 'Números', 'Grupos', 'Pagamentos', 'Aviso', 'Ajustes'] as const
type Tab = (typeof TABS)[number]

const fmt = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const ago = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  return s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 172800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} dias`
}
const left = (ms: number) => {
  const d = (ms - Date.now()) / 86400_000
  return d <= 0 ? 'vencido' : d < 1 ? `${Math.round(d * 24)} h` : `${Math.round(d)} dias`
}
const phone = (n: string) => {
  const d = n.replace(/\D/g, '')
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d
}
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const TEST_PLANS = new Set(['test', 'grouptest'])

export default function Lq() {
  const [key, setKey] = useState(() => {
    try {
      return localStorage.getItem(KEY) || ''
    } catch {
      return ''
    }
  })
  const [st, setSt] = useState<State | null>(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [tab, setTab] = useState<Tab>('Status')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow, noarchive'
    document.head.appendChild(meta)
    document.title = '·'
    return () => meta.remove()
  }, [])

  const load = useCallback(async (k = key) => {
    if (!k) return
    const r = await fetch(`${API}/state`, { headers: { authorization: `Bearer ${k}` } }).catch(() => null)
    if (!r) return setErr('Sem conexão.')
    if (!r.ok) {
      const d = await r.json().catch(() => ({}))
      setErr(d.error || 'Erro.')
      if (r.status === 401) {
        setKey('')
        try {
          localStorage.removeItem(KEY)
        } catch {
          /* sem armazenamento */
        }
      }
      return
    }
    setErr('')
    setSt(await r.json())
  }, [key])

  useEffect(() => {
    load()
    const t = setInterval(() => load(), 30_000)
    return () => clearInterval(t)
  }, [load])

  const act = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true)
    setMsg('')
    const r = await fetch(`${API}/act`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    if (!r || !r.ok) {
      setMsg(`⚠️ ${d.error || 'Não deu certo.'}`)
      return null
    }
    setMsg(ok ? `✅ ${ok}` : '✅ Feito.')
    load()
    return d
  }

  if (!key || !st) return <Login onKey={(k) => { setKey(k); try { localStorage.setItem(KEY, k) } catch { /* sem armazenamento */ } load(k) }} err={err} hasKey={!!key} />

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl">Painel</h1>
        <div className="flex gap-2">
          <button className="btn-soft min-h-9 px-3 text-sm" onClick={() => load()}>Atualizar</button>
          <button className="btn-ghost min-h-9 text-sm" onClick={() => { try { localStorage.removeItem(KEY) } catch { /* */ } setKey(''); setSt(null) }}>Sair</button>
        </div>
      </header>
      <nav className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Seções">
        {TABS.map((t) => (
          <button key={t} className="chip shrink-0" aria-pressed={tab === t} onClick={() => { setTab(t); setMsg('') }}>{t}</button>
        ))}
      </nav>
      {msg && <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-sm" role="status">{msg}</p>}
      <div className="mt-4 space-y-4">
        {tab === 'Status' && <StatusTab st={st} act={act} busy={busy} apiKey={key} />}
        {tab === 'Números' && <NumbersTab st={st} act={act} busy={busy} />}
        {tab === 'Grupos' && <GroupsTab st={st} act={act} busy={busy} />}
        {tab === 'Pagamentos' && <PaymentsTab st={st} />}
        {tab === 'Aviso' && <BroadcastTab st={st} act={act} busy={busy} />}
        {tab === 'Ajustes' && <ConfigTab st={st} act={act} busy={busy} />}
      </div>
    </div>
  )
}

type Act = (body: Record<string, unknown>, ok?: string) => Promise<Record<string, unknown> | null>

function Login({ onKey, err, hasKey }: { onKey: (k: string) => void; err: string; hasKey: boolean }) {
  const [v, setV] = useState('')
  return (
    <div className="mx-auto flex min-h-[80vh] max-w-sm flex-col justify-center px-4">
      <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) onKey(v.trim()) }} className="space-y-3">
        <input className="field" type="password" autoComplete="current-password" placeholder="Senha" value={v} onChange={(e) => setV(e.target.value)} aria-label="Senha" />
        <button className="btn-main w-full" disabled={!v.trim()}>Entrar</button>
        {err && <p className="text-sm text-red-600">{err}</p>}
        {hasKey && !err && <p className="text-sm text-muted">Carregando…</p>}
      </form>
    </div>
  )
}

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="panel p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface px-3 py-2.5">
      <div className="label">{label}</div>
      <div className="mt-0.5 text-xl tabular-nums">{value}</div>
    </div>
  )
}

function StatusTab({ st, act, busy, apiKey }: { st: State; act: Act; busy: boolean; apiKey: string }) {
  const hb = st.hb
  const online = !!hb && hb.connected && Date.now() - hb.at < 3 * 60_000
  const [logs, setLogs] = useState('')
  const [since, setSince] = useState('-30min')
  const income = st.payments.filter((p) => !TEST_PLANS.has(p.plan)).reduce((a, p) => a + p.amount, 0)
  const getLogs = async () => {
    const asked = await act({ op: 'bot.logs', since }, 'Logs pedidos. Chegam em até 1 minuto.')
    if (!asked) return
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 10_000))
      const r = await fetch(`${API}/logs`, { headers: { authorization: `Bearer ${apiKey}` } }).catch(() => null)
      const d = r && r.ok ? await r.json() : null
      if (d?.text && d.at > Date.now() - 120_000) return setLogs(d.text)
    }
    setLogs('Os logs não chegaram. Tente de novo.')
  }
  return (
    <>
      <Card title="Robô" right={<span className={`rounded-full px-2.5 py-1 text-xs ${online ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{online ? 'online' : 'fora do ar'}</span>}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Versão" value={<span className="mono">{hb?.version || '—'}</span>} />
          <Stat label="Sinal" value={hb ? `há ${ago(hb.at)}` : '—'} />
          <Stat label="Figurinhas (nº)" value={hb?.stats?.lastNumber ?? '—'} />
          <Stat label="Contatos" value={st.contacts} />
          <Stat label="Hoje no privado" value={hb?.stats?.today ? `${hb.stats.today.made} / ${hb.stats.today.people} pessoas` : '—'} />
          <Stat label="Pagos ativos" value={Object.values(st.paid).filter((v) => v > Date.now()).length} />
          <Stat label="Grupos pagos" value={Object.values(st.groups).filter((v) => v > Date.now()).length} />
          <Stat label="Recebido" value={brl(income)} />
        </div>
        {hb?.updateError && <p className="mt-3 text-sm text-red-600">Erro na atualização: {hb.updateError}</p>}
        {!!hb?.selftest?.fails?.length && <p className="mt-3 text-sm text-red-600">Autoteste: {hb.selftest.fails.join(' · ')}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-soft" disabled={busy || st.updateQueued} onClick={() => confirm('Atualizar o robô? Ele reinicia por alguns segundos.') && act({ op: 'bot.update' }, 'Atualização pedida. O robô reinicia em até 1 minuto.')}>{st.updateQueued ? 'Atualização na fila' : 'Atualizar robô'}</button>
          <button className="btn-soft" disabled={busy} onClick={() => act({ op: 'contacts.refresh' }, 'Contatos pedidos ao robô.')}>Recarregar contatos</button>
        </div>
      </Card>
      <Card title="Logs">
        <div className="flex gap-2">
          <select className="field max-w-40" value={since} onChange={(e) => setSince(e.target.value)} aria-label="Período">
            {['-10min', '-30min', '-60min', '-3h', '-12h'].map((s) => <option key={s} value={s}>{s.replace('-', 'últimos ')}</option>)}
          </select>
          <button className="btn-main" disabled={busy} onClick={getLogs}>Ver logs</button>
        </div>
        {logs && <pre className="mono mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl bg-surface p-3 text-[11px] leading-snug">{logs}</pre>}
      </Card>
    </>
  )
}

function NumberList({ title, hint, list, extra, onAdd, onRemove, busy, render }: { title: string; hint: string; list: string[]; extra?: React.ReactNode; onAdd: (n: string) => void; onRemove: (n: string) => void; busy: boolean; render?: (n: string) => React.ReactNode }) {
  const [v, setV] = useState('')
  return (
    <Card title={`${title} (${list.length})`}>
      <p className="label mb-3">{hint}</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.replace(/\D/g, '').length >= 8) { onAdd(v); setV('') } }}>
        <input className="field" inputMode="tel" placeholder="DDD + número" value={v} onChange={(e) => setV(e.target.value)} aria-label={`Adicionar em ${title}`} />
        <button className="btn-main shrink-0" disabled={busy || v.replace(/\D/g, '').length < 8}>Adicionar</button>
      </form>
      {extra}
      <ul className="mt-3 divide-y divide-line">
        {list.map((n) => (
          <li key={n} className="flex items-center justify-between gap-2 py-2">
            <span className="tabular-nums">{render ? render(n) : phone(n)}</span>
            <button className="btn-ghost min-h-9 text-sm text-red-600" disabled={busy} onClick={() => confirm(`Tirar ${phone(n)}?`) && onRemove(n)}>Tirar</button>
          </li>
        ))}
        {!list.length && <li className="py-2 text-sm text-muted">Ninguém.</li>}
      </ul>
    </Card>
  )
}

const withDdi = (v: string) => {
  const d = v.replace(/\D/g, '')
  return d.length === 10 || d.length === 11 ? `55${d}` : d
}

function NumbersTab({ st, act, busy }: { st: State; act: Act; busy: boolean }) {
  const owners = st.hb?.stats?.owners ?? []
  const paid = Object.entries(st.paid).filter(([, v]) => v > Date.now()).sort((a, b) => b[1] - a[1])
  const [pn, setPn] = useState('')
  const [pd, setPd] = useState('30')
  return (
    <>
      <NumberList
        title="Sem limite"
        hint="Fazem figurinhas à vontade no privado e nos grupos."
        list={st.unlimited}
        busy={busy}
        onAdd={(n) => act({ op: 'unlimited.add', n: withDdi(n) }, 'Agora sem limite. Vale em até 1 minuto.')}
        onRemove={(n) => act({ op: 'unlimited.remove', n }, 'Tirado da lista.')}
        extra={!!owners.length && <p className="mt-3 text-sm text-muted">Donos (fixos no servidor): {owners.map(phone).join(', ')}</p>}
      />
      <NumberList
        title="Modo teste"
        hint="Mesmo sendo dono ou sem limite, passa a ter o limite grátis (a contagem do dia zera ao entrar)."
        list={st.testing}
        busy={busy}
        onAdd={(n) => act({ op: 'testing.add', n: withDdi(n) }, 'Modo teste ligado. Vale em até 1 minuto.')}
        onRemove={(n) => act({ op: 'testing.remove', n }, 'Modo teste desligado.')}
      />
      <Card title={`Pagos (${paid.length})`}>
        <p className="label mb-3">Liberar dias sem limite (soma ao que a pessoa já tem).</p>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); act({ op: 'paid.grant', n: withDdi(pn), days: Number(pd) }, `Liberado por ${pd} dias.`).then((d) => d && setPn('')) }}>
          <input className="field min-w-0 flex-1" inputMode="tel" placeholder="DDD + número" value={pn} onChange={(e) => setPn(e.target.value)} aria-label="Número" />
          <select className="field w-28" value={pd} onChange={(e) => setPd(e.target.value)} aria-label="Dias">
            {['1', '7', '30', '90', '365'].map((d) => <option key={d} value={d}>{d} dia{d === '1' ? '' : 's'}</option>)}
          </select>
          <button className="btn-main" disabled={busy || pn.replace(/\D/g, '').length < 8}>Liberar</button>
        </form>
        <ul className="mt-3 divide-y divide-line">
          {paid.map(([n, until]) => (
            <li key={n} className="flex items-center justify-between gap-2 py-2">
              <span className="tabular-nums">{phone(n)} <span className="text-sm text-muted">· {left(until)} (até {fmt(until)})</span></span>
              <button className="btn-ghost min-h-9 text-sm text-red-600" disabled={busy} onClick={() => confirm(`Encerrar o plano de ${phone(n)}?`) && act({ op: 'paid.grant', n, days: 0 }, 'Plano encerrado.')}>Encerrar</button>
            </li>
          ))}
          {!paid.length && <li className="py-2 text-sm text-muted">Ninguém com plano ativo.</li>}
        </ul>
      </Card>
      <NumberList
        title="Bloqueados"
        hint="O robô ignora por completo (spam, robôs de empresas)."
        list={st.ignored}
        busy={busy}
        onAdd={(n) => act({ op: 'ignored.add', n: withDdi(n) }, 'Bloqueado.')}
        onRemove={(n) => act({ op: 'ignored.remove', n }, 'Desbloqueado.')}
      />
    </>
  )
}

function GroupsTab({ st, act, busy }: { st: State; act: Act; busy: boolean }) {
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const info = new Map((st.groupInfo?.list ?? []).map((g) => [g.id, g]))
    const ids = new Set([...info.keys(), ...Object.keys(st.groups)])
    return [...ids]
      .map((id) => ({ id, name: info.get(id)?.name || '(robô fora do grupo)', size: info.get(id)?.size ?? 0, until: st.groups[id] || 0, inside: info.has(id) }))
      .filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (b.until > Date.now() ? 1 : 0) - (a.until > Date.now() ? 1 : 0) || b.size - a.size)
  }, [st, q])
  return (
    <Card title={`Grupos (${rows.length})`} right={st.groupInfo ? <span className="text-xs text-muted">lista de há {ago(st.groupInfo.at)}</span> : null}>
      <input className="field mb-3" placeholder="Buscar grupo" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar grupo" />
      {!st.groupInfo && <p className="mb-3 text-sm text-muted">A lista com nomes chega em até 10 minutos depois que o robô atualizar.</p>}
      <ul className="divide-y divide-line">
        {rows.map((g) => {
          const active = g.until > Date.now()
          return (
            <li key={g.id} className="py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{g.name}</div>
                  <div className="text-sm text-muted">
                    {g.inside ? `${g.size} pessoas · ` : ''}
                    {active ? <span className="text-green-700">pago · {left(g.until)}</span> : g.until ? `venceu ${fmt(g.until)}` : 'grátis (2 por pessoa)'}
                  </div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {[1, 7, 30].map((d) => (
                  <button key={d} className="btn-soft min-h-9 px-3 text-sm" disabled={busy} onClick={() => act({ op: 'group.grant', g: g.id, days: d }, `Grupo liberado por +${d} dia${d === 1 ? '' : 's'}.`)}>+{d}d</button>
                ))}
                {active && <button className="btn-ghost min-h-9 text-sm text-red-600" disabled={busy} onClick={() => confirm(`Encerrar o plano de "${g.name}"?`) && act({ op: 'group.grant', g: g.id, days: 0 }, 'Plano do grupo encerrado.')}>Encerrar plano</button>}
                {g.inside && <button className="btn-ghost min-h-9 text-sm text-red-600" disabled={busy} onClick={() => confirm(`O robô vai SAIR de "${g.name}". Continuar?`) && act({ op: 'group.leave', g: g.id }, 'O robô sai do grupo em até 1 minuto.')}>Sair do grupo</button>}
              </div>
            </li>
          )
        })}
        {!rows.length && <li className="py-2 text-sm text-muted">Nenhum grupo.</li>}
      </ul>
    </Card>
  )
}

const PLAN_NAME: Record<string, string> = { day: '1 dia', week: '7 dias', month: '30 dias', group: 'grupo 30 dias', test: 'teste', grouptest: 'teste grupo' }

function PaymentsTab({ st }: { st: State }) {
  const real = st.payments.filter((p) => !TEST_PLANS.has(p.plan))
  const month = new Date()
  const thisMonth = real.filter((p) => { const d = new Date(p.at); return d.getMonth() === month.getMonth() && d.getFullYear() === month.getFullYear() })
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Total" value={brl(real.reduce((a, p) => a + p.amount, 0))} />
        <Stat label="Este mês" value={brl(thisMonth.reduce((a, p) => a + p.amount, 0))} />
        <Stat label="Vendas" value={real.length} />
      </div>
      <Card title="Últimos Pix pagos">
        <ul className="divide-y divide-line">
          {st.payments.map((p, i) => (
            <li key={i} className={`flex items-center justify-between gap-2 py-2 ${TEST_PLANS.has(p.plan) ? 'opacity-50' : ''}`}>
              <div className="min-w-0">
                <div className="tabular-nums">{phone(p.user)}</div>
                <div className="text-sm text-muted">{PLAN_NAME[p.plan] || p.plan} · {fmt(p.at)}</div>
              </div>
              <span className="tabular-nums">{brl(p.amount)}</span>
            </li>
          ))}
          {!st.payments.length && <li className="py-2 text-sm text-muted">Nenhum ainda.</li>}
        </ul>
      </Card>
    </>
  )
}

function BroadcastTab({ st, act, busy }: { st: State; act: Act; busy: boolean }) {
  const b = st.hb?.broadcast
  const job = st.broadcast
  const [text, setText] = useState('')
  const same = b && job && b.id === job.id
  return (
    <>
      <Card title="Aviso atual">
        {job ? (
          <>
            <pre className="whitespace-pre-wrap rounded-xl bg-surface p-3 text-sm">{job.text}</pre>
            <p className="mt-3 text-sm">
              {same ? `${b.sent} de ${job.total} enviados · ${b.failed} sem WhatsApp · ` : `${job.total} na lista · `}
              {same && b.done ? 'terminado' : same && b.running ? 'enviando' : 'parado'}
            </p>
            {same && !b.done && b.running && <button className="btn-soft mt-3" disabled={busy} onClick={() => confirm('Pausar o aviso?') && act({ op: 'broadcast.stop' }, 'Aviso pausado.')}>Pausar</button>}
          </>
        ) : <p className="text-sm text-muted">Nenhum aviso.</p>}
      </Card>
      <Card title="Novo aviso">
        <p className="label mb-3">Vai para todos os {st.contacts} contatos, 1 a cada 30–60 s. <span className="mono">{'{oi}'}</span> vira uma saudação diferente para cada um.</p>
        <textarea className="field min-h-40 py-3" value={text} onChange={(e) => setText(e.target.value)} placeholder={'{oi} ...'} aria-label="Texto do aviso" />
        <button className="btn-main mt-3" disabled={busy || !text.trim()} onClick={() => confirm(`Enviar para ${st.contacts} contatos? Isso substitui o aviso atual.`) && act({ op: 'broadcast.send', text }, 'Aviso na fila. Começa em até 1 minuto.').then((d) => d && setText(''))}>Enviar para todos</button>
      </Card>
    </>
  )
}

function ConfigTab({ st, act, busy }: { st: State; act: Act; busy: boolean }) {
  const [c, setC] = useState({ dailyLimit: String(st.config.dailyLimit ?? 2), groupFree: String(st.config.groupFree ?? 2), groupDaily: String(st.config.groupDaily ?? 150) })
  const field = (k: keyof typeof c, label: string, hint: string) => (
    <label className="block">
      <span className="font-medium">{label}</span>
      <span className="label block">{hint}</span>
      <input className="field mt-1.5 w-28" inputMode="numeric" value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value.replace(/\D/g, '') })} />
    </label>
  )
  return (
    <Card title="Limites">
      <div className="space-y-4">
        {field('dailyLimit', 'Grátis por dia no privado', 'Por pessoa.')}
        {field('groupFree', 'Grátis por dia no grupo', 'Por pessoa, em grupo sem plano.')}
        {field('groupDaily', 'Teto do grupo pago', 'Figurinhas por dia, por grupo.')}
      </div>
      <button className="btn-main mt-5" disabled={busy} onClick={() => act({ op: 'config.set', dailyLimit: Number(c.dailyLimit), groupFree: Number(c.groupFree), groupDaily: Number(c.groupDaily) }, 'Salvo. Vale em até 1 minuto.')}>Salvar</button>
    </Card>
  )
}

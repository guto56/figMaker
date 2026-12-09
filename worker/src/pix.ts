// Pix pelo Mercado Pago: quem atinge o limite diário do robô paga centavos e fica sem limite.
// Só libera quando a API do Mercado Pago confirma o pagamento (status aprovado, valor e referência
// iguais aos que nós criamos). Aviso de webhook, comprovante em foto ou "paguei" não liberam nada sozinhos.

export const PLANS = {
  day: { amount: 0.99, days: 1, label: '1 dia sem limite' },
  week: { amount: 2.49, days: 7, label: '7 dias sem limite' },
  month: { amount: 4.9, days: 30, label: '30 dias sem limite' },
  // grupo: o robô fica liberado para todos do grupo (pago por qualquer membro, o tempo soma)
  group: { amount: 9.9, days: 30, label: '30 dias no grupo, todos sem limite' },
  // só para o dono testar (o robô nunca oferece): 1 centavo, 1 hora
  test: { amount: 0.01, days: 1 / 24, label: 'teste (1 hora sem limite)' },
  grouptest: { amount: 0.01, days: 1 / 24, label: 'teste do grupo (1 hora)' },
} as const
export type Plan = keyof typeof PLANS

export type PixRecord = {
  id: string
  user: string
  plan: Plan
  amount: number
  ref: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired'
  created: number
  expiresAt: number
  until?: number
  group?: string
}

export const isGroupPlan = (plan: Plan) => plan === 'group' || plan === 'grouptest'
/** Identificador do grupo (parte antes de @g.us): só dígitos e hífen. */
export const groupOf = (g: string) => (/^[\d-]{10,40}$/.test(String(g || '').split('@')[0]) ? String(g).split('@')[0] : '')

type Store = {
  get<T>(k: string): Promise<T | null>
  put(k: string, v: unknown, ttlSec?: number): Promise<void>
  /** grava várias chaves de uma vez (tudo ou nada) */
  putMany?(entries: [string, unknown][]): Promise<void>
}

const MP = 'https://api.mercadopago.com'
const PAY_MINUTES = 30
export const digitsOf = (u: string) => String(u || '').split('@')[0].split(':')[0].replace(/\D/g, '').slice(0, 20)

/** Data no formato que o Mercado Pago aceita (horário de Brasília). */
function mpDate(ms: number) {
  const d = new Date(ms - 3 * 3600_000)
  return d.toISOString().replace('Z', '-03:00')
}

const randHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('')

/** Cria (ou reaproveita, se ainda vale) a cobrança Pix da pessoa. */
export async function createPix(token: string, store: Store, user: string, plan: Plan, notifyUrl: string, groupId = '', price?: number) {
  const who = digitsOf(user)
  if (!who || who.length < 8) throw new Error('pessoa inválida')
  const group = isGroupPlan(plan) ? groupOf(groupId) : ''
  if (isGroupPlan(plan) && !group) throw new Error('grupo inválido')
  const p = { ...PLANS[plan], amount: price && price > 0 ? Math.round(price * 100) / 100 : PLANS[plan].amount }
  // mesma pessoa (ou mesmo grupo), mesmo plano, cobrança ainda aberta: devolve a mesma (não cria várias)
  const openKey = `pix:open:${group ? 'g' + group : who}:${plan}`
  const openId = await store.get<string>(openKey)
  if (openId) {
    const rec = await store.get<PixRecord & { qr: string; qrBase64: string }>(`pix:${openId}`)
    if (rec && rec.status === 'pending' && rec.expiresAt - Date.now() > 5 * 60_000) return rec
  }
  const ref = `zf-${plan}-${randHex(8)}`
  const expiresAt = Date.now() + PAY_MINUTES * 60_000
  const r = await fetch(`${MP}/v1/payments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-idempotency-key': ref },
    body: JSON.stringify({
      transaction_amount: p.amount,
      description: `Zapfig - ${p.label}`,
      payment_method_id: 'pix',
      external_reference: ref,
      notification_url: notifyUrl,
      date_of_expiration: mpDate(expiresAt),
      payer: { email: `cliente-${randHex(6)}@zapfig.site` },
    }),
  })
  const d = (await r.json().catch(() => ({}))) as {
    id?: number
    message?: string
    point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string } }
  }
  const td = d.point_of_interaction?.transaction_data
  if (!r.ok || !d.id || !td?.qr_code) throw new Error(`Mercado Pago recusou (${r.status}${d.message ? ': ' + d.message : ''})`)
  const rec = { id: String(d.id), user: who, plan, amount: p.amount, ref, status: 'pending' as const, created: Date.now(), expiresAt, qr: td.qr_code, qrBase64: td.qr_code_base64 || '', ...(group ? { group } : {}) }
  await store.put(`pix:${rec.id}`, rec, 3 * 24 * 3600)
  await store.put(openKey, rec.id, PAY_MINUTES * 60)
  return rec
}

/**
 * Confere o pagamento direto na API do Mercado Pago. Só libera com status "approved",
 * Pix, em reais, com o mesmo valor e a mesma referência que nós criamos.
 */
export async function checkPix(token: string, store: Store, id: string) {
  if (!/^\d{1,20}$/.test(id)) return null
  const rec = await store.get<PixRecord>(`pix:${id}`)
  if (!rec) return null
  if (rec.status !== 'pending') return rec
  const r = await fetch(`${MP}/v1/payments/${id}`, { headers: { authorization: `Bearer ${token}` } })
  if (!r.ok) return rec
  const d = (await r.json().catch(() => ({}))) as { status?: string; transaction_amount?: number; external_reference?: string; payment_method_id?: string; currency_id?: string }
  const genuine =
    d.status === 'approved' &&
    d.payment_method_id === 'pix' &&
    d.currency_id === 'BRL' &&
    d.external_reference === rec.ref &&
    Math.abs(Number(d.transaction_amount) - rec.amount) < 0.001
  if (genuine) {
    // plano de grupo libera o grupo; os outros, a pessoa
    const listKey = rec.group ? 'bot:groups' : 'bot:paid'
    const who = rec.group || rec.user
    const paid = (await store.get<Record<string, number>>(listKey)) ?? {}
    const base = Math.max(Date.now(), paid[who] || 0)
    const until = base + PLANS[rec.plan].days * 24 * 3600_000
    paid[who] = until
    // tira os vencidos há mais de 30 dias (o robô ainda avisa o grupo que venceu)
    for (const [k, v] of Object.entries(paid)) if (v < Date.now() - (rec.group ? 30 * 24 * 3600_000 : 0)) delete paid[k]
    await store.put(listKey, paid)
    const done = { ...rec, status: 'approved' as const, until }
    await store.put(`pix:${id}`, done, 3 * 24 * 3600)
    await store.put(`pix:paidlog:${id}`, { user: rec.user, plan: rec.plan, amount: rec.amount, at: Date.now(), ...(rec.group ? { group: rec.group } : {}) }, 400 * 24 * 3600)
    return done
  }
  if (d.status === 'rejected' || d.status === 'cancelled' || (d.status === 'pending' && Date.now() > rec.expiresAt + 5 * 60_000)) {
    const done = { ...rec, status: (d.status === 'rejected' ? 'rejected' : d.status === 'cancelled' ? 'cancelled' : 'expired') as PixRecord['status'] }
    await store.put(`pix:${id}`, done, 3 * 24 * 3600)
    return done
  }
  return rec
}

/** Grupos pagos e até quando (inclui os vencidos há pouco, para o robô avisar). */
export async function groupList(store: Store) {
  return (await store.get<Record<string, number>>('bot:groups')) ?? {}
}

/** Liberação manual pelo dono (dias somados ao que já tem; 0 ou negativo encerra). */
export async function grantGroup(store: Store, group: string, days: number) {
  const g = groupOf(group)
  if (!g) return null
  const list = await groupList(store)
  const until = days > 0 ? Math.max(Date.now(), list[g] || 0) + days * 24 * 3600_000 : Date.now() - 1000
  list[g] = until
  await store.put('bot:groups', list)
  return until
}

/** 1º dia grátis do grupo: só uma vez por grupo e só se não estiver pago. Devolve o "até" ou null. */
export async function grantTrial(store: Store, group: string) {
  const g = groupOf(group)
  if (!g) return null
  const trials = (await store.get<Record<string, number>>('bot:trials')) ?? {}
  const list = await groupList(store)
  if (trials[g] || (list[g] || 0) > Date.now()) return null
  const until = Date.now() + 24 * 3600_000
  list[g] = until
  trials[g] = until
  if (store.putMany) await store.putMany([['bot:groups', list], ['bot:trials', trials]])
  else {
    await store.put('bot:trials', trials)
    await store.put('bot:groups', list)
  }
  return until
}

/** Quem pagou e até quando (só os que ainda valem). */
export async function paidList(store: Store) {
  const paid = (await store.get<Record<string, number>>('bot:paid')) ?? {}
  return Object.fromEntries(Object.entries(paid).filter(([, v]) => v > Date.now()))
}

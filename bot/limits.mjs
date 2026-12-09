// Limite de figurinhas feitas pelo robô: 2 por pessoa por dia (horário de Brasília).
// As figurinhas pedidas pelo site (código ZAPFIG) não contam.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

export let DAILY_LIMIT = Number(process.env.DAILY_LIMIT || 2)
/** Limite grátis por dia no privado, ajustado pelo painel. */
export function setDailyLimit(n) {
  n = Number(n)
  if (Number.isInteger(n) && n >= 0 && n <= 50) DAILY_LIMIT = n
}
// números sem limite (ex.: o dono), separados por vírgula; compara pelo final do número,
// com e sem o 9 depois do DDD, porque o WhatsApp registra alguns números sem ele
const clean = (list) => list.map((n) => String(n).replace(/\D/g, '')).filter((n) => n.length >= 8)
const UNLIMITED = clean((process.env.UNLIMITED_NUMBERS || '').split(','))
export const OWNERS = UNLIMITED
// lista extra que vem do site (atualizada a cada sinal de vida), para liberar números sem mexer no servidor
let extra = []
export function setExtraUnlimited(list) {
  if (Array.isArray(list)) extra = clean(list)
}
// números que o robô ignora por completo (lista do site): robôs de empresas, spam
let ignored = []
export function setIgnored(list) {
  if (Array.isArray(list)) ignored = clean(list)
}
export function isIgnored(jid) {
  const d = String(jid).split('@')[0].replace(/\D/g, '')
  return ignored.some((n) => d.endsWith(n) || d.endsWith(n.slice(-8)))
}
mkdirSync('data', { recursive: true })
// quem pagou o Pix: número → até quando (ms). Vem do site a cada sinal de vida e na hora do pagamento.
const PAID_FILE = 'data/pagos.json'
let paid = {}
try {
  paid = JSON.parse(readFileSync(PAID_FILE, 'utf8'))
} catch {
  /* ninguém pagou ainda */
}
const digitsOf = (jid) => String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
export function setPaid(map, replace = false) {
  if (!map || typeof map !== 'object') return
  // a lista do site manda (o painel pode tirar alguém antes da hora)
  if (replace) paid = {}
  for (const [k, v] of Object.entries(map)) if (Number(v) > (paid[k] || 0)) paid[k] = Number(v)
  for (const [k, v] of Object.entries(paid)) if (v < Date.now()) delete paid[k]
  try {
    writeFileSync(PAID_FILE, JSON.stringify(paid))
  } catch {
    /* sem disco: fica só na memória */
  }
}
/** Até quando a pessoa está sem limite pelo Pix (0 = não pagou). */
export function paidUntil(jid) {
  const d = digitsOf(jid)
  let best = 0
  for (const [k, v] of Object.entries(paid)) if (v > Date.now() && (d === k || (d.length >= 8 && k.endsWith(d.slice(-8)) && d.endsWith(k.slice(-8))))) best = Math.max(best, v)
  return best
}
/** Dono do robô: os números do UNLIMITED_NUMBERS do servidor (a lista do site não conta). */
export function isOwner(jid) {
  const d = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
  return d.length >= 8 && UNLIMITED.some((n) => d.endsWith(n) || d.endsWith(n.slice(-8)))
}
// modo teste (lista do painel): o número passa a ter o limite de quem não paga
let testing = []
export function isTesting(jid) {
  const d = digitsOf(jid)
  return d.length >= 8 && testing.some((n) => d === n || d.endsWith(n.slice(-8)))
}
export function setTestingList(list) {
  if (!Array.isArray(list)) return
  const before = testing
  testing = clean(list)
  // quem acabou de entrar no teste começa o dia do zero
  const fresh = testing.filter((n) => !before.includes(n))
  if (!fresh.length) return
  roll()
  for (const j of Object.keys(state.counts)) {
    const d = digitsOf(j)
    if (fresh.some((n) => d === n || d.endsWith(n.slice(-8)))) delete state.counts[j]
  }
  save()
}
export function isUnlimited(jid) {
  const d = String(jid).split('@')[0].replace(/\D/g, '')
  if (paidUntil(jid)) return true
  if (isTesting(jid)) return false
  return [...UNLIMITED, ...extra].some((n) => d.endsWith(n) || d.endsWith(n.slice(-8)))
}
const FILE = 'data/limites.json'

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
let state = { day: today(), counts: {} }
try {
  state = JSON.parse(readFileSync(FILE, 'utf8'))
} catch {
  /* primeiro uso */
}
function roll() {
  if (state.day !== today()) state = { day: today(), counts: {} }
}
const save = () => writeFileSync(FILE, JSON.stringify(state))

export function remaining(jid) {
  if (isUnlimited(jid)) return Infinity
  roll()
  return Math.max(0, DAILY_LIMIT - (state.counts[jid] || 0))
}
// quem recebeu figurinha hoje no privado (grátis, pago, sem limite ou pelo site); grupos não contam
const ACTIVE_FILE = 'data/ativos.json'
let active = { day: today(), people: [] }
try {
  active = JSON.parse(readFileSync(ACTIVE_FILE, 'utf8'))
} catch {
  /* primeiro uso */
}
export function markActive(jid) {
  if (String(jid).endsWith('@g.us')) return
  if (active.day !== today()) active = { day: today(), people: [] }
  const d = digitsOf(jid)
  if (!d || active.people.includes(d)) return
  active.people.push(d)
  try {
    writeFileSync(ACTIVE_FILE, JSON.stringify(active))
  } catch {
    /* sem disco: fica só na memória */
  }
}
// figurinhas entregues por origem e por dia (privado, grupo, site): para o painel
const USE_FILE = 'data/uso.json'
let usage = {}
try {
  usage = JSON.parse(readFileSync(USE_FILE, 'utf8'))
} catch {
  /* primeiro uso */
}
export function countUse(kind) {
  const d = today()
  usage[d] = usage[d] || {}
  usage[d][kind] = (usage[d][kind] || 0) + 1
  for (const k of Object.keys(usage).sort().slice(0, -40)) delete usage[k]
  try {
    writeFileSync(USE_FILE, JSON.stringify(usage))
  } catch {
    /* sem disco: fica só na memória */
  }
}
/** Últimos 14 dias: { 'AAAA-MM-DD': { private, group, site } }. */
export const usageDays = () => Object.fromEntries(Object.entries(usage).sort().slice(-14))
/** Uso de hoje no privado: pessoas diferentes que receberam figurinha. */
export function todayStats() {
  if (active.day !== today()) active = { day: today(), people: [] }
  return { people: active.people.length }
}
export function consume(jid) {
  if (isUnlimited(jid)) return
  roll()
  state.counts[jid] = (state.counts[jid] || 0) + 1
  save()
}

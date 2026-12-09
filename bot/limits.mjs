// Limite de figurinhas feitas pelo robô: 2 por pessoa por dia (horário de Brasília).
// As figurinhas pedidas pelo site (código ZAPFIG) não contam.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

export const DAILY_LIMIT = Number(process.env.DAILY_LIMIT || 2)
// números sem limite (ex.: o dono), separados por vírgula; compara pelo final do número,
// com e sem o 9 depois do DDD, porque o WhatsApp registra alguns números sem ele
const clean = (list) => list.map((n) => String(n).replace(/\D/g, '')).filter((n) => n.length >= 8)
const UNLIMITED = clean((process.env.UNLIMITED_NUMBERS || '').split(','))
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
export function setPaid(map) {
  if (!map || typeof map !== 'object') return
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
// modo teste do dono ("modo teste"): o número dele passa a ter o limite de quem não paga
const TEST_FILE = 'data/modo-teste.json'
let testing = []
try {
  testing = JSON.parse(readFileSync(TEST_FILE, 'utf8'))
} catch {
  /* ninguém em teste */
}
export function isTesting(jid) {
  const d = digitsOf(jid)
  return d.length >= 8 && testing.some((n) => d === n || d.endsWith(n.slice(-8)))
}
export function setTesting(jids, on) {
  const ds = jids.map(digitsOf).filter((d) => d.length >= 8)
  testing = testing.filter((n) => !ds.some((d) => d === n || d.endsWith(n.slice(-8))))
  if (on) testing.push(...ds)
  try {
    writeFileSync(TEST_FILE, JSON.stringify(testing))
  } catch {
    /* sem disco: fica só na memória */
  }
  roll()
  for (const j of jids) delete state.counts[j]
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
export function consume(jid) {
  if (isUnlimited(jid)) return
  roll()
  state.counts[jid] = (state.counts[jid] || 0) + 1
  save()
}

// Quem usa o robô: registro simples (primeira e última vez, figurinhas feitas) e a lista de contatos tirada das sessões de criptografia do WhatsApp.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const FILE = 'data/usuarios.json'
mkdirSync('data', { recursive: true })
let users = {}
try {
  users = JSON.parse(readFileSync(FILE, 'utf8'))
} catch {
  /* primeiro uso */
}
let timer = null
const save = () => {
  clearTimeout(timer)
  timer = setTimeout(() => writeFileSync(FILE, JSON.stringify(users)), 2000)
  timer.unref?.()
}
const numberOf = (jid) => String(jid || '').split('@')[0].split(':')[0]

/** Registra uma interação. kind: 'msg' (mandou mensagem), 'made' (figurinha pela conversa), 'code' (código do site). */
export function track(jid, kind = 'msg') {
  const id = numberOf(jid)
  if (!id) return
  const u = (users[id] ||= { first: Date.now(), last: 0, made: 0, codes: 0, lid: String(jid).endsWith('@lid') })
  u.last = Date.now()
  if (kind === 'made') u.made++
  if (kind === 'code') u.codes++
  save()
}

// agenda do número do robô: contatos que o WhatsApp manda (agenda, conversas, membros de grupos)
const AGENDA = 'data/agenda.json'
let agenda = new Set()
try {
  agenda = new Set(JSON.parse(readFileSync(AGENDA, 'utf8')))
} catch {
  /* primeiro uso */
}
let agendaTimer = null
/** Guarda ids de contatos vistos (jid, @lid ou número). Aceita strings ou objetos { id, phoneNumber, lid }. */
export function noteContacts(list) {
  const before = agenda.size
  for (const c of list || []) {
    const ids = typeof c === 'string' ? [c] : [c?.phoneNumber, c?.id, c?.lid]
    // prefere o número real; @lid só se não houver número
    const pn = ids.find((j) => j && /@s\.whatsapp\.net$/.test(String(j)))
    const id = pn || ids.find((j) => j && /@(lid|s\.whatsapp\.net)$/.test(String(j)))
    if (id) agenda.add(numberOf(id))
  }
  if (agenda.size !== before) {
    clearTimeout(agendaTimer)
    agendaTimer = setTimeout(() => writeFileSync(AGENDA, JSON.stringify([...agenda])), 5000)
    agendaTimer.unref?.()
  }
}

/** Total de contatos que o número do robô conhece (fala ou não fala, agenda, grupos), sem repetir. */
export function allContactsCount(authDir, self = '') {
  const lidToPn = lidMap(authDir)
  const me = numberOf(self)
  const all = new Set(contacts(authDir, self).map((c) => c.number))
  for (const id of agenda) {
    const pn = lidToPn[id] || id
    if (pn && pn !== me && pn.length >= 10) all.add(pn)
  }
  return all.size
}

function lidMap(authDir) {
  const out = {}
  if (!existsSync(authDir)) return out
  for (const f of readdirSync(authDir)) {
    const m = f.match(/^lid-mapping-(\d+)_reverse\.json$/)
    if (!m) continue
    try {
      out[m[1]] = String(JSON.parse(readFileSync(join(authDir, f), 'utf8'))).replace(/\D/g, '')
    } catch {
      /* arquivo corrompido: ignora */
    }
  }
  return out
}

/** Lista de contatos: registro + sessões guardadas pelo Baileys (com o número real quando o WhatsApp usa @lid). */
export function contacts(authDir, self = '') {
  const lidToPn = {}
  const sessions = new Set()
  if (existsSync(authDir)) {
    for (const f of readdirSync(authDir)) {
      const m = f.match(/^lid-mapping-(\d+)_reverse\.json$/)
      if (m) {
        try {
          lidToPn[m[1]] = String(JSON.parse(readFileSync(join(authDir, f), 'utf8'))).replace(/\D/g, '')
        } catch {
          /* arquivo corrompido: ignora */
        }
        continue
      }
      const s = f.match(/^session-(\d+)(_\d+)?[.-]/)
      if (s) sessions.add(s[1])
    }
  }
  const me = numberOf(self)
  const out = new Map()
  const add = (rawId, extra = {}) => {
    const pn = lidToPn[rawId] || rawId
    if (!pn || pn === me || pn.length < 10) return
    const prev = out.get(pn) || { number: pn, made: 0, codes: 0 }
    out.set(pn, { ...prev, ...extra, made: Math.max(prev.made, extra.made || 0), codes: Math.max(prev.codes, extra.codes || 0) })
  }
  for (const id of sessions) add(id)
  for (const [id, u] of Object.entries(users)) add(id, { first: u.first, last: u.last, made: u.made, codes: u.codes })
  return [...out.values()].sort((a, b) => (b.last || 0) - (a.last || 0))
}

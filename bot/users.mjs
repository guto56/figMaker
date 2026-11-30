// Quem usa o robô: registro simples (primeira e última vez, figurinhas feitas, se pediu para não
// receber avisos) e a lista de contatos tirada das sessões de criptografia do WhatsApp.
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

export function setOptOut(jid, value = true) {
  const id = numberOf(jid)
  if (!id) return
  ;(users[id] ||= { first: Date.now(), last: Date.now(), made: 0, codes: 0 }).optout = value
  save()
}
export const isOptOut = (jid) => !!users[numberOf(jid)]?.optout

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
  for (const [id, u] of Object.entries(users)) add(id, { first: u.first, last: u.last, made: u.made, codes: u.codes, optout: !!u.optout })
  return [...out.values()].sort((a, b) => (b.last || 0) - (a.last || 0))
}

// Aviso de novidades para quem já usou o robô: devagar (30 a 60 s entre mensagens), com pequenas
// variações no começo do texto, retomando de onde parou se o robô reiniciar.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isIgnored } from './limits.mjs'

const FILE = 'data/aviso.json'
mkdirSync('data', { recursive: true })
let state = { id: '', sent: [], failed: [], done: false }
try {
  state = JSON.parse(readFileSync(FILE, 'utf8'))
} catch {
  /* nenhum aviso ainda */
}
const save = () => writeFileSync(FILE, JSON.stringify(state))
let running = false
let stop = false
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const OPENINGS = ['Oi!', 'Olá!', 'Oi, tudo bem?', 'E aí!', 'Oii!']

export const broadcastStatus = () => ({ id: state.id, sent: state.sent.length, failed: state.failed.length, done: state.done, running })
export function stopBroadcast() {
  stop = true
}

/** job: { id, text, numbers } — text começa com "{oi}", trocado por uma saudação diferente a cada envio. */
export async function runBroadcast(sock, job, log = console) {
  if (!job?.id || running) return
  if (state.id !== job.id) state = { id: job.id, sent: [], failed: [], done: false }
  if (state.done) return
  running = true
  stop = false
  try {
    for (const raw of job.numbers) {
      if (stop) break
      // identificador do WhatsApp (ex.: 1234@lid, de quem mandou mensagem que falhou): manda direto
      const direct = /^\d+@(lid|s\.whatsapp\.net)$/.test(String(raw)) ? String(raw) : ''
      const n = direct || String(raw).replace(/\D/g, '')
      if (!n || state.sent.includes(n) || state.failed.includes(n) || isIgnored(direct || `${n}@s.whatsapp.net`)) continue
      try {
        // o WhatsApp diz o identificador certo (alguns números do Brasil não têm o 9 no cadastro)
        const [hit] = direct ? [{ exists: true, jid: direct }] : (await sock.onWhatsApp(n).catch(() => [])) || []
        if (!hit?.exists) {
          state.failed.push(n)
          save()
          continue
        }
        const opening = OPENINGS[Math.floor(Math.random() * OPENINGS.length)]
        await sock.sendPresenceUpdate('composing', hit.jid).catch(() => {})
        await sleep(1500 + Math.random() * 2000)
        await sock.sendMessage(hit.jid, { text: job.text.replace('{oi}', opening) })
        state.sent.push(n)
      } catch (e) {
        log.error?.('aviso', n.slice(-4), e?.message)
        state.failed.push(n)
      }
      save()
      await sleep(30_000 + Math.random() * 30_000)
    }
    if (!stop) state.done = true
    save()
    log.log?.(`aviso ${state.id}: ${state.sent.length} enviados, ${state.failed.length} sem WhatsApp/erro`)
  } finally {
    running = false
  }
}

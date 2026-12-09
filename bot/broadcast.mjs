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
const GROUP_OPENINGS = ['Oi, pessoal!', 'Olá, grupo!', 'E aí, galera!', 'Oi, gente!']

export const broadcastStatus = () => ({ id: state.id, sent: state.sent.length, failed: state.failed.length, done: state.done, running })
export function stopBroadcast() {
  stop = true
}

/** job: { id, text, numbers } — text começa com "{oi}", trocado por uma saudação diferente a cada envio.
 * getSock devolve a conexão atual (ela muda quando o robô reconecta).
 * Falha de conexão não conta como "sem WhatsApp": espera e tenta de novo; muitas seguidas, para e retoma depois. */
export async function runBroadcast(getSock, job, log = console) {
  if (!job?.id || running) return
  if (state.id !== job.id) {
    // aviso que substitui um pausado (job.skip = id dele): quem já recebeu o anterior fica de fora
    const keep = job.skip && state.id === job.skip ? state.sent : []
    state = { id: job.id, sent: [...keep], failed: [], done: false }
  }
  // reenvio para quem falhou (pedido pelo painel/site com retryFailed = marca única)
  if (job.retryFailed && state.retried !== job.retryFailed) {
    state.failed = []
    state.done = false
    state.retried = job.retryFailed
    save()
  }
  if (state.done) return
  running = true
  stop = false
  let errs = 0
  try {
    // aviso só para grupos: a lista é a dos grupos em que o robô está agora (guardada para retomar igual)
    if (job.target === 'groups') {
      if (!state.groups?.length) {
        const sock = typeof getSock === 'function' ? getSock() : getSock
        state.groups = Object.keys((await sock.groupFetchAllParticipating()) || {}).filter((g) => g.endsWith('@g.us'))
        save()
        log.log?.(`aviso ${state.id}: ${state.groups.length} grupos`)
      }
      job = { ...job, numbers: state.groups }
    }
    for (let i = 0; i < job.numbers.length; i++) {
      if (stop) break
      const raw = job.numbers[i]
      // identificador do WhatsApp (ex.: 1234@lid, de quem mandou mensagem que falhou): manda direto
      const direct = /^\d+(?:-\d+)?@(lid|s\.whatsapp\.net|g\.us)$/.test(String(raw)) ? String(raw) : ''
      const n = direct || String(raw).replace(/\D/g, '')
      if (!n || state.sent.includes(n) || state.failed.includes(n) || (!n.endsWith('@g.us') && isIgnored(direct || `${n}@s.whatsapp.net`))) continue
      const sock = typeof getSock === 'function' ? getSock() : getSock
      let step = 'lookup'
      try {
        // o WhatsApp diz o identificador certo (alguns números do Brasil não têm o 9 no cadastro)
        const [hit] = direct ? [{ exists: true, jid: direct }] : (await sock.onWhatsApp(n)) || []
        if (!hit?.exists) {
          state.failed.push(n)
          save()
          errs = 0
          continue
        }
        step = 'send'
        const opens = n.endsWith('@g.us') ? GROUP_OPENINGS : OPENINGS
        const opening = opens[Math.floor(Math.random() * opens.length)]
        await sock.sendPresenceUpdate('composing', hit.jid).catch(() => {})
        await sleep(1500 + Math.random() * 2000)
        await sock.sendMessage(hit.jid, { text: job.text.replace('{oi}', opening) })
        state.sent.push(n)
        errs = 0
      } catch (e) {
        // conexão caiu ou o WhatsApp não respondeu: não marca a pessoa, tenta de novo depois
        log.error?.('aviso', n.slice(-4), e?.message)
        state.tries = state.tries || {}
        // a mesma pessoa falhando sempre (e não a conexão): desiste dela
        if (step === 'send' && (state.tries[n] = (state.tries[n] || 0) + 1) >= 4) {
          state.failed.push(n)
          save()
          continue
        }
        if (++errs >= 5) {
          log.log?.(`aviso ${state.id}: pausado por falhas seguidas, retoma em seguida`)
          return
        }
        i--
        await sleep(60_000)
        continue
      }
      save()
      await sleep(30_000 + Math.random() * 30_000)
    }
    if (!stop) state.done = true
    save()
    log.log?.(`aviso ${state.id}: ${state.sent.length} enviados, ${state.failed.length} sem WhatsApp`)
  } finally {
    running = false
  }
}

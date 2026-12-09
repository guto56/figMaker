// Robô do Zapfig: quando alguém manda "ZAPFIG <código>" para o número do robô,
// ele busca a figurinha no site e responde com ela (com som, animada ou normal).
// O robô só responde; nunca inicia conversa com ninguém.
import 'dotenv/config'
import {
  default as makeWASocket,
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  generateWAMessageFromContent,
  prepareWAMessageMedia,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import { randomBytes } from 'node:crypto'
import { execFile, execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { createFlow } from './flow.mjs'
import { setPrices } from './prices.mjs'
import { markRestart, pendingJobs, restartReason } from './jobs.mjs'
import { createGroups, groupPitch, setGroupConfig } from './groups.mjs'
import { warmCutout } from './cutout.mjs'
import { setupTiktok, tiktokInfo, tiktokReady } from './tiktok.mjs'
import { OWNERS, countUse, isIgnored, markActive, usageDays, setDailyLimit, setExtraUnlimited, setIgnored, setPaid, setTestingList, todayStats } from './limits.mjs'
import { allContactsCount, contacts, noteContacts, track } from './users.mjs'
import { broadcastStatus, runBroadcast, stopBroadcast } from './broadcast.mjs'
import { STICKER_AUDIO_MAX, toStickerAudio, uniqueOgg } from './maker.mjs'
import { inspectIncomingStickers } from './inspect.mjs'
import { cleanFigs, lastNumber, loadFig, nextNumber, storeFig } from './archive.mjs'
import { attachAudio, oggSeconds, patchStickerDecoder, patchStickerEncoder, uniqueWebp } from './sound-sticker.mjs'

const API = (process.env.ZAPFIG_API || 'https://zapfig.site').replace(/\/$/, '')
const TOKEN = process.env.BOT_TOKEN
const PAIR_NUMBER = (process.env.PAIR_NUMBER || '').replace(/\D/g, '')
const AUTH_DIR = process.env.AUTH_DIR || './auth'
if (!TOKEN) {
  console.error('Falta BOT_TOKEN no arquivo .env')
  process.exit(1)
}

const log = pino({ level: process.env.LOG_LEVEL || 'warn' })
const CODE = /\bZAPFIG\s+([A-Z2-9]{6})\b/i

patchStickerEncoder()
patchStickerDecoder()
if (process.env.DUMP_STICKERS === "1") inspectIncomingStickers() // diagnóstico, desligado por padrão

// anti-abuso por pessoa: no máximo 15 figurinhas por hora
const perSender = new Map()
function allowed(jid) {
  const now = Date.now()
  const list = (perSender.get(jid) || []).filter((t) => now - t < 3600_000)
  if (list.length >= 15) return false
  list.push(now)
  perSender.set(jid, list)
  return true
}

// contas do WhatsApp Business: muita gente usa o app Business no dia a dia, então o robô responde;
// o teto por hora evita conversa sem fim com robôs de atendimento (bancos, lojas, operadoras)
const perBiz = new Map()
function bizAllowed(jid, name) {
  const now = Date.now()
  const list = (perBiz.get(jid) || []).filter((t) => now - t < 3600_000)
  if (list.length >= 40) {
    if (list.length === 40) console.log(`conta comercial ${jid} (${name}) passou de 40 mensagens na hora: pausando`)
    list.push(now)
    perBiz.set(jid, list)
    return false
  }
  list.push(now)
  perBiz.set(jid, list)
  return true
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// sinal de vida para o site (alerta ao dono se o robô cair)
let connected = false
// versão do código (commit) e atualização remota: quando o dono pede pelo site, o robô
// baixa a versão nova da branch, instala dependências se mudaram e reinicia (systemd liga de novo)
const REPO = new URL('..', import.meta.url).pathname
const BRANCH = process.env.BRANCH || 'claude/keen-cray-naswc6'
const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', timeout: 120_000 }).trim()
let VERSION = ''
try { VERSION = git('rev-parse', '--short=7', 'HEAD') } catch { /* sem git */ }
let updateError = ''
let updating = false

/** Instala as dependências numa pasta à parte, confere que abrem e só então troca (o robô nunca fica sem node_modules). */
function installDeps() {
  const bot = join(REPO, 'bot')
  const next = join(bot, '.deps-next')
  rmSync(next, { recursive: true, force: true })
  mkdirSync(next)
  for (const f of ['package.json', 'package-lock.json']) copyFileSync(join(bot, f), join(next, f))
  execFileSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: next, stdio: 'ignore', timeout: 600_000 })
  // as peças principais precisam abrir com o Node deste servidor
  execFileSync(process.execPath, ['--input-type=module', '-e', "await import('sharp').then((s) => s.default({ create: { width: 2, height: 2, channels: 3, background: '#fff' } }).png().toBuffer()); await import('@whiskeysockets/baileys')"], { cwd: next, stdio: 'ignore', timeout: 120_000 })
  const old = join(bot, '.deps-old')
  rmSync(old, { recursive: true, force: true })
  if (existsSync(join(bot, 'node_modules'))) renameSync(join(bot, 'node_modules'), old)
  renameSync(join(next, 'node_modules'), join(bot, 'node_modules'))
  rmSync(old, { recursive: true, force: true })
  rmSync(next, { recursive: true, force: true })
}

function selfUpdate() {
  if (updating) return
  updating = true
  try {
    const lockBefore = git('hash-object', 'bot/package-lock.json')
    git('fetch', '-q', '--depth', '1', 'origin', BRANCH)
    const next = git('rev-parse', '--short=7', 'FETCH_HEAD')
    if (next === VERSION) {
      updating = false
      return
    }
    git('checkout', '-q', '-f', 'FETCH_HEAD')
    if (git('hash-object', 'bot/package-lock.json') !== lockBefore) {
      try {
        installDeps()
      } catch (e) {
        // dependências novas não instalaram: volta o código para a versão que roda com as atuais
        git('checkout', '-q', '-f', VERSION)
        throw new Error(`dependências: ${String(e?.message || e).slice(0, 200)}`)
      }
    }
    console.log(`atualizado ${VERSION} -> ${next}, reiniciando…`)
    markRestart('update')
    process.exit(0)
  } catch (e) {
    updateError = String(e?.message || e).slice(0, 300)
    console.error('atualização falhou:', updateError)
    updating = false
  }
}

/** Manda ao site o log do serviço (journalctl) a partir de `since`, sem as linhas de diagnóstico. */
function sendLogs(since) {
  if (!/^(-\d{1,4}(min|h)|\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?|\d{2}:\d{2})$/.test(since)) return
  execFile('sudo', ['-n', 'journalctl', '-u', 'zapfig-bot', '--since', since, '--no-pager', '-o', 'short-iso'], { maxBuffer: 20 * 1024 * 1024, timeout: 60_000 }, (e, out, errOut) => {
    // a biblioteca de criptografia imprime as sessões (com chaves) no log: essas linhas nunca saem do servidor
    let secret = false
    const lines = String(out || errOut || e?.message || '').split('\n').filter((l) => {
      if (/Closing session|Removing old closed session|Closing open session|SessionEntry \{/.test(l)) secret = true
      if (!secret) return !l.includes(' DUMP ')
      if (/: \}$/.test(l)) secret = false // fim do bloco (a chave fechando sozinha)
      return false
    })
    const text = lines.slice(-1500).join('\n')
    api('/api/bot/logs', { method: 'PUT', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: text }).catch(() => {})
  })
}

/** Manda ao site a lista de quem já falou com o robô (para avisos de novidades). */
let botSelf = ''
let currentSock = null
function sendContacts() {
  try {
    const list = contacts(AUTH_DIR, botSelf)
    api('/api/bot/contacts', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(list) }).catch(() => {})
  } catch (e) {
    console.error('contatos:', e?.message)
  }
}

// grupos em que o robô está (nome e tamanho), para o painel; a cada 10 min
let groupInfoAt = 0
async function groupInfo() {
  if (!currentSock || !connected || Date.now() - groupInfoAt < 10 * 60_000) return undefined
  groupInfoAt = Date.now()
  try {
    const all = await currentSock.groupFetchAllParticipating()
    for (const g of Object.values(all)) noteContacts(g.participants)
    return Object.values(all).slice(0, 500).map((g) => ({ id: String(g.id).split('@')[0], name: String(g.subject || '').slice(0, 80), size: g.participants?.length || 0 }))
  } catch {
    return undefined
  }
}

let contactsAll = { at: 0, n: undefined }
function contactsTotal() {
  if (Date.now() - contactsAll.at > 10 * 60_000) {
    try {
      contactsAll = { at: Date.now(), n: allContactsCount(AUTH_DIR, botSelf) }
    } catch {
      contactsAll.at = Date.now()
    }
  }
  return contactsAll.n
}

async function heartbeat() {
  try {
    const stats = { node: process.version, lastNumber: lastNumber(), today: todayStats(), owners: OWNERS, usage: usageDays(), contactsAll: contactsTotal() }
    const r = await api('/api/bot/heartbeat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ connected, version: VERSION, updateError: updateError || undefined, broadcast: broadcastStatus(), selftest: selftestResult || undefined, stats, groupInfo: await groupInfo() }) })
    if (r.ok) selftestResult = null
    const d = await r.json().catch(() => ({}))
    if (Array.isArray(d.unlimited)) setExtraUnlimited(d.unlimited)
    if (Array.isArray(d.ignored)) setIgnored(d.ignored)
    if (d.paid && typeof d.paid === 'object') setPaid(d.paid, true)
    if (Array.isArray(d.testing)) setTestingList(d.testing)
    if (d.config && typeof d.config === 'object') {
      if (d.config.dailyLimit !== undefined) setDailyLimit(d.config.dailyLimit)
      setGroupConfig(d.config)
      setPrices(d.config.prices)
    }
    // painel: sair de um grupo
    if (Array.isArray(d.leave) && currentSock) for (const g of d.leave.slice(0, 10)) if (/^\d{6,30}(-\d+)?$/.test(String(g))) await currentSock.groupLeave(`${g}@g.us`).then(() => console.log('saí do grupo', g)).catch((e) => console.error('sair do grupo:', e?.message))
    if (d.groups && typeof d.groups === 'object') groups.setGroups(d.groups, d.trials)
    if (d.logs) sendLogs(d.logs)
    if (d.contacts) sendContacts()
    if (d.broadcast?.stop) stopBroadcast()
    else if (d.broadcast?.id && currentSock) runBroadcast(() => currentSock, d.broadcast, console).catch((e) => console.error('aviso:', e?.message))
    if (d.update) selfUpdate()
  } catch { /* site fora do ar: tenta no próximo minuto */ }
}
setInterval(heartbeat, 60_000).unref?.()

// autoteste diário: atualiza o yt-dlp e testa o TikTok de verdade daqui do servidor;
// o resultado vai no próximo sinal de vida e o site avisa o dono no celular se falhar
let selftestResult = null
async function selfTest() {
  const fails = []
  try {
    await setupTiktok()
    if (!tiktokReady()) fails.push('yt-dlp não está instalado: vídeos e sons do TikTok parados.')
    else {
      const tt = await memeAi.tiktok('meme engraçado').catch(() => [])
      const links = tt.map((it) => it.page).filter(Boolean).slice(0, 3)
      if (!tt.length) fails.push('a busca do TikTok (Google) voltou vazia.')
      else if (links.length && !(await tiktokInfo(links).catch(() => [])).length) fails.push('o yt-dlp não abriu nenhum vídeo do TikTok (o TikTok pode ter mudado).')
    }
  } catch (e) {
    fails.push(`autoteste: ${e?.message || e}`)
  }
  selftestResult = { fails }
  console.log('autoteste:', fails.length ? fails.join(' | ') : 'tudo ok')
}
setTimeout(() => selfTest(), 15 * 60_000).unref?.()
setInterval(selfTest, 24 * 3600_000).unref?.()
// figurinhas numeradas com mais de 60 dias saem do disco
cleanFigs()
setInterval(cleanFigs, 24 * 3600 * 1000).unref?.()
const handled = new Set()
// mensagem que chegou ilegível e não foi reenviada legível em 1 min: pede para a pessoa mandar de novo
// (mandar uma mensagem para ela refaz a criptografia entre os dois, e a próxima chega legível)
const unreadable = new Map() // id → { jid, timer }
const nudged = new Map() // pessoa → quando pediu
function watchUnreadable(m) {
  const jid = m.key.remoteJid
  if (!jid || !/@(lid|s\.whatsapp\.net)$/.test(jid) || unreadable.has(m.key.id) || handled.has(m.key.id)) return
  const ts = Number(m.messageTimestamp || 0) * 1000
  if (ts && Date.now() - ts > 3 * 60_000) return
  const timer = setTimeout(async () => {
    unreadable.delete(m.key.id)
    if (handled.has(m.key.id) || Date.now() - (nudged.get(jid) || 0) < 30 * 60_000 || !currentSock) return
    nudged.set(jid, Date.now())
    console.log(`mensagem de ${jid} não ficou legível: pedindo para mandar de novo`)
    await currentSock.sendMessage(jid, { text: '😕 Sua mensagem chegou ilegível aqui (falha do WhatsApp). Pode mandar de novo, por favor?' }).catch((e) => console.error('pedir reenvio:', e?.message))
  }, 60_000)
  unreadable.set(m.key.id, { jid, timer })
}
/** Chegou mensagem legível: cancela o pedido de reenvio dela (e de outras da mesma pessoa). */
function readable(m) {
  for (const [id, u] of unreadable) {
    if (id !== m.key.id && u.jid !== m.key.remoteJid) continue
    clearTimeout(u.timer)
    unreadable.delete(id)
    if (id === m.key.id) console.log(`mensagem de ${u.jid} chegou legível no reenvio`)
  }
}
let failures = 0
let lastFail = 0

async function api(path, init = {}) {
  const r = await fetch(`${API}${path}`, { ...init, headers: { authorization: `Bearer ${TOKEN}`, ...(init.headers || {}) } })
  return r
}

async function fetchJob(code) {
  const r = await api(`/api/bot/send/${code}`)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`site respondeu ${r.status}`)
  const job = await r.json()
  const webp = Buffer.from(await (await api(`/api/bot/send/${code}/webp`)).arrayBuffer())
  let ogg = null
  if (job.hasSound) ogg = Buffer.from(await (await api(`/api/bot/send/${code}/ogg`)).arrayBuffer())
  return { ...job, webp, ogg }
}

// mensagens enviadas ficam guardadas 30 min: quando o celular de quem recebe não
// consegue abrir uma mensagem, ele pede de novo e o Baileys reenvia a partir daqui
const SENT_TTL = 30 * 60 * 1000
const sent = new Map()
function remember(id, message) {
  if (!id || !message) return
  sent.set(id, message)
  setTimeout(() => sent.delete(id), SENT_TTL).unref?.()
}

/** Tenta de novo quando o envio do arquivo ao WhatsApp falha (rede instável). */
async function retry(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= tries) throw e
      console.error(`envio falhou (tentativa ${i}): ${e?.message}`)
      await sleep(1500 * i)
    }
  }
}

/** Envia a figurinha com número (Zapfig #230…) e guarda para reenvio; devolve o número. job.number = reenvio. */
async function sendSticker(sock, jid, job, quoted) {
  const upload = { upload: sock.waUploadToServer }
  const original = { webp: job.webp, ogg: job.ogg || null }
  const n = job.number || nextNumber()
  // arquivo único a cada envio: a mesma foto não pode virar a mesma figurinha (celular reaproveita a antiga)
  job = { ...job, webp: uniqueWebp(job.webp, `zapfig.site #${n}`) }
  const media = await retry(() => prepareWAMessageMedia({ sticker: job.webp, isAnimated: job.kind === 'animated' }, upload))
  media.stickerMessage.isAnimated = job.kind === 'animated'
  if (job.ogg) {
    // arquivo único a cada envio (a prévia e reenvios da mesma figurinha usam o mesmo som)
    // som longo ou pesado não toca na figurinha: corta em STICKER_AUDIO_MAX s e recomprime
    let ogg = job.ogg
    if (ogg.length > 30000 || oggSeconds(ogg) > STICKER_AUDIO_MAX) ogg = await toStickerAudio(ogg, 'ogg', STICKER_AUDIO_MAX).catch(() => ogg)
    job = { ...job, ogg: await uniqueOgg(ogg).catch(() => ogg) }
    const { audioMessage } = await retry(() => prepareWAMessageMedia({ audio: job.ogg, mimetype: 'audio/ogg; codecs=opus' }, upload))
    // igual ao áudio de uma figurinha com som feita no app: sem ptt e sem waveform
    audioMessage.mimetype = 'audio/ogg; codecs=opus'
    audioMessage.seconds = oggSeconds(job.ogg)
    delete audioMessage.ptt
    delete audioMessage.waveform
    attachAudio(media.stickerMessage, audioMessage)
  }
  const content = { stickerMessage: media.stickerMessage }
  // o WhatsApp usa um segredo por mensagem em figurinhas com som
  if (job.ogg) content.messageContextInfo = { messageSecret: randomBytes(32) }
  const msg = generateWAMessageFromContent(jid, content, { userJid: sock.user?.id, quoted })
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id })
  remember(msg.key.id, msg.message)
  if (!job.number) {
    storeFig(n, { jid, alt: job.alt, kind: job.kind, ...original })
    countUse(job.src || (String(jid).endsWith('@g.us') ? 'group' : 'private'))
  }
  markActive(jid)
  return n
}

// criar figurinha pela conversa (foto/vídeo → texto → som → figurinha)
async function aiReply(stage, text) {
  const r = await api('/api/bot/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stage, text }) })
  if (!r.ok) {
    console.error('IA respondeu', r.status)
    return null
  }
  return (await r.json().catch(() => ({}))).reply || null
}
// memes e imagens por IA (o site guarda as chaves e os limites)
const ttCache = new Map() // busca do TikTok → resultados (6 h): poupa o Google (Serper)
const memeAi = {
  async meme(idea) {
    const r = await api('/api/ai/meme', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idea }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || 'IA indisponível')
    return d.options
  },
  // IA de visão: miniaturas (JPEG pequenos) → ordem das que combinam e as que não servem
  async rank(q, jpegs) {
    const r = await api('/api/bot/rank', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, images: jpegs.map((b) => b.toString('base64')) }), signal: AbortSignal.timeout(12_000) })
    return r.ok ? r.json() : null
  },
  // busca digitada → busca otimizada pela IA (nome do meme, inglês, tipo)
  async query(q) {
    const r = await api('/api/bot/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q }) })
    return r.ok ? r.json() : null
  },
  async klipy(type, q) {
    const r = await api(`/api/media/klipy?type=${type}&q=${encodeURIComponent(q)}`)
    const d = await r.json().catch(() => ({}))
    return (d.items || []).filter((it) => it.full && it.preview).map((it) => ({ title: it.title, thumb: it.preview, full: it.full, sound: type === 'clips', src: 'klipy' }))
  },
  // imagens: Google; se vier pouco, completa com figurinhas do KLIPY
  async images(q, { en = '' } = {}) {
    let items = []
    try {
      const r = await api('/api/ai/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q }) })
      const d = await r.json().catch(() => ({}))
      items = (d.items || []).map((it) => ({ title: it.title, thumb: it.thumb || it.image, full: it.image, src: 'google' }))
    } catch { /* segue com o KLIPY */ }
    if (items.length < 8) items.push(...(await memeAi.klipy('stickers', en || q).catch(() => [])).slice(0, 12 - items.length))
    return items
  },
  // TikTok primeiro (o site acha os links; o yt-dlp baixa aqui); se não achar, clipes e GIFs do KLIPY
  async tiktok(q) {
    const key = q.toLowerCase().trim()
    const hit = ttCache.get(key)
    if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.items
    const r = await api(`/api/media/tiktok?q=${encodeURIComponent(q)}`)
    const d = await r.json().catch(() => ({}))
    // links sem arquivo só servem se o yt-dlp estiver instalado
    const items = (d.items || []).filter((it) => it.full || (it.page && tiktokReady()))
    if (items.length) ttCache.set(key, { at: Date.now(), items })
    if (ttCache.size > 500) ttCache.delete(ttCache.keys().next().value)
    return items
  },
  // vídeos: TikTok (com som) e clipes do KLIPY ao mesmo tempo; GIF pedido: GIFs do KLIPY primeiro
  async videos(q, { en = '', gif = false } = {}) {
    const enQ = en ? Promise.resolve(en) : memeAi.query(q).then((o) => o?.en || q).catch(() => q)
    const tiktok = (async () => {
      const tt = await memeAi.tiktok(q).catch(() => [])
      const direct = tt.filter((it) => it.full).map((it) => ({ title: it.title, thumb: it.thumb, full: it.full, sound: true, src: 'tiktok' }))
      if (direct.length) return direct
      // só links: miniatura e duração de cada um (em paralelo); sem miniatura = não abre, fica de fora
      const info = await tiktokInfo(tt.filter((it) => it.page).map((it) => it.page)).catch(() => [])
      return info.filter((it) => it.thumb && (!it.duration || it.duration <= 180))
        .map((it) => ({ title: tt.find((x) => x.page === it.page)?.title || it.title, thumb: it.thumb, page: it.page, sound: true, src: 'tiktok' }))
    })()
    const klipy = enQ.then((e) => memeAi.klipy(gif ? 'gifs' : 'clips', e)).catch(() => [])
    const [tt, kl] = await Promise.all([tiktok, klipy])
    const out = gif ? [...kl.slice(0, 8), ...tt] : [...tt, ...kl.slice(0, 8)]
    if (out.length) return out
    return memeAi.klipy(gif ? 'clips' : 'gifs', await enQ).catch(() => [])
  },
  // áudio de voz → texto (no site, pelo Whisper)
  async hear(mp3, seconds) {
    const r = await api('/api/bot/hear', { method: 'POST', headers: { 'content-type': 'audio/mpeg', 'x-seconds': String(seconds || 30) }, body: mp3 })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || 'não ouvi')
    return String(d.text || '')
  },
  async image(prompt) {
    const r = await api('/api/ai/image', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) })
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'IA indisponível')
    return Buffer.from(await r.arrayBuffer())
  },
}
// conversa de criação: a IA transforma o pedido em ações (meme, desenho, texto, som, gerar)
async function agentReply(context, text) {
  const r = await api('/api/bot/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ context, text, find: true }) })
  if (!r.ok) {
    console.error('IA (agente) respondeu', r.status)
    return null
  }
  return r.json()
}
// Pix (Mercado Pago, pelo site): cria a cobrança e confere se pagou
const pix = {
  async create(user, plan, group) {
    const r = await api('/api/bot/pix', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, plan, group }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || 'Pix indisponível')
    return d
  },
  async status(id) {
    const r = await api(`/api/bot/pix/${encodeURIComponent(id)}`)
    if (!r.ok) return null
    return r.json().catch(() => null)
  },
}
const flow = createFlow({ sendSticker, log: console, ai: aiReply, memeAi, agent: agentReply, pix })
// plano para grupos: liberação pelo ID do grupo; o dono pode liberar na mão pelo próprio grupo
async function grantGroup(gid, days, trial = false) {
  const r = await api('/api/bot/pix/grant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ group: gid, days, trial }) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || 'não liberou')
  return d.until
}
// códigos do site já entregues (guardados no disco: valem também depois de reiniciar)
const CODES_FILE = 'data/codes.json'
const codesBusy = new Set()
let codesDone = {}
try {
  codesDone = JSON.parse(readFileSync(CODES_FILE, 'utf8'))
} catch {
  /* primeiro uso */
}
function codeSent(code) {
  const now = Date.now()
  codesDone[code] = now
  for (const [k, t] of Object.entries(codesDone)) if (now - t > 2 * 86400_000) delete codesDone[k]
  try {
    mkdirSync('data', { recursive: true })
    writeFileSync(CODES_FILE, JSON.stringify(codesDone))
  } catch {
    /* sem disco: fica na memória */
  }
}
const groupMeta = new Map() // grupo → { at, meta }
let sockRef = null
// papo no grupo (quando chamam o robô com @): IA do site, com regras próprias
async function groupChat(text, history, name) {
  const r = await api('/api/bot/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'group', text, history, name }) })
  if (!r.ok) {
    console.error('IA (grupo) respondeu', r.status)
    return null
  }
  return (await r.json().catch(() => ({}))).reply || null
}
const groups = createGroups({ sendSticker, pix, grant: grantGroup, log: console, chat: groupChat })
const botIds = (sock) => [sock?.user?.id, sock?.user?.lid, sock?.authState?.creds?.me?.lid].filter(Boolean).map((j) => String(j).split('@')[0].split(':')[0])
const GROUP_ASK = /^(?:grupo|grupos|plano (?:de |para |pra )?grupos?|(?:robo|bot|zapfig) (?:no|pro|para o|pra o|em) grupo|colocar no grupo|como coloco no grupo|quero no (?:meu )?grupo)$/
setInterval(() => groups.tick(currentSock).catch((e) => console.error('grupos:', e?.message)), 3600_000).unref?.()

async function handle(sock, m, live = true) {
  const jid = m.key.remoteJid
  if (jid?.endsWith('@g.us') && !m.key.fromMe) {
    if (live) await groups.handle(sock, m, botIds(sock)).catch((e) => console.error('grupo:', e?.message))
    return
  }
  if (!jid || m.key.fromMe || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return
  if (m.verifiedBizName && !bizAllowed(jid, m.verifiedBizName)) return
  const alt = m.key.remoteJidAlt || m.key.participantAlt || ''
  if (isIgnored(jid) || (alt && isIgnored(alt))) return
  const text = m.message?.conversation || m.message?.extendedTextMessage?.text || ''
  // "grupo": explica o plano para grupos
  if (live && GROUP_ASK.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[?!.]/g, '').trim())) {
    await sock.sendMessage(jid, { text: groupPitch(botIds(sock)[0]) }, { quoted: m }).catch(() => {})
    return
  }
  // "#230": manda de novo a figurinha numerada (quando o som some ou ela fica indisponível no celular)
  const again = text.trim().match(/^#\s*(\d{3,7})$/)
  if (again && live) {
    const n = Number(again[1])
    const fig = loadFig(n, jid, alt)
    if (!fig) {
      await sock.sendMessage(jid, { text: `Não achei a figurinha *#${n}* 🤔\nSó dá pra pedir de novo as suas, até 60 dias depois de feitas.` }, { quoted: m }).catch(() => {})
      return
    }
    try {
      await sendSticker(sock, jid, { ...fig, number: n }, m)
      await sock.sendMessage(jid, { text: `Aqui está a *#${n}* de novo ✅\nPara guardar: toque e segure → *Favoritar* ⭐` }).catch(() => {})
      console.log(`reenviada #${n}`)
    } catch (e) {
      console.error('falha ao reenviar', n, e?.message)
      await sock.sendMessage(jid, { text: 'Não consegui mandar agora. Tente de novo em um minuto.' }, { quoted: m }).catch(() => {})
    }
    return
  }
  const found = text.match(CODE)
  if (!found) {
    // pedidos que chegaram com o robô desligado: só os códigos do site são atendidos
    if (live) await flow.onMessage(sock, m).catch((e) => console.error('conversa:', e?.message))
    return
  }
  const code = found[1].toUpperCase()
  // cada código sai uma vez só (a pessoa repete o código enquanto o robô está fora e tudo chega junto)
  if (codesBusy.has(code)) return
  if (codesDone[code]) {
    // repetido logo em seguida (chegou tudo junto): fica quieto
    if (live && Date.now() - codesDone[code] > 120_000) await sock.sendMessage(jid, { text: 'Essa figurinha já foi enviada ✅ Olhe um pouco acima na conversa.\nPara outra, gere um código novo no site.' }, { quoted: m }).catch(() => {})
    return
  }
  if (!allowed(jid)) return
  codesBusy.add(code)
  await sock.readMessages([m.key]).catch(() => {})
  await sock.sendPresenceUpdate('composing', jid).catch(() => {})
  await sleep(800 + Math.random() * 1500)
  try {
    const job = await fetchJob(code)
    if (!job) {
      await sock.sendMessage(jid, { text: 'Esse código expirou ou já foi usado. Gere outro no site do Zapfig.' }, { quoted: m })
      return
    }
    const n = await sendSticker(sock, jid, { ...job, alt, src: 'site' }, m)
    codeSent(code)
    await sock.sendMessage(jid, { text: `Figurinha *#${n}* 🔢\nSe um dia o som sumir, mande *#${n}* aqui que eu mando de novo.` }).catch(() => {})
    await api(`/api/bot/send/${code}/done`, { method: 'POST' }).catch(() => {})
    track(m.key.remoteJidAlt || jid, 'code')
    console.log(`enviada ${code} (${job.kind}${job.ogg ? ', com som' : ''})`)
  } catch (e) {
    console.error('falha ao enviar', code, e?.message)
    await sock.sendMessage(jid, { text: 'Não consegui mandar agora. Tente de novo em um minuto.' }, { quoted: m }).catch(() => {})
  } finally {
    codesBusy.delete(code)
    await sock.sendPresenceUpdate('paused', jid).catch(() => {})
  }
}

let jobsResumed = false
restartReason() // lê o motivo da última reinicialização antes de qualquer coisa

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
  // versão atual do WhatsApp Web (direto do site dele); com versão velha o WhatsApp recusa a conexão (código 405)
  let version
  try {
    const web = await fetchLatestWaWebVersion()
    if (web?.isLatest) version = web.version
  } catch {
    /* tenta a lista do Baileys */
  }
  if (!version) version = (await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))).version
  console.log(`versão do WhatsApp Web: ${version ? version.join('.') : 'padrão do Baileys'}`)
  const sock = makeWASocket({
    version,
    auth: state,
    logger: log,
    // o pareamento por código só aceita um navegador conhecido
    browser: Browsers.macOS('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    // reenvio quando o celular de quem recebe pede a mensagem de novo
    getMessage: async (key) => sent.get(key.id),
    // dados dos grupos guardados por 5 min: sem isso cada envio no grupo consulta o WhatsApp de novo
    cachedGroupMetadata: async (jid) => {
      const hit = groupMeta.get(jid)
      if (hit && Date.now() - hit.at < 5 * 60_000) return hit.meta
      const meta = await sockRef?.groupMetadata(jid).catch(() => null)
      if (meta) groupMeta.set(jid, { at: Date.now(), meta })
      return meta || undefined
    },
  })
  sockRef = sock
  // guarda tudo o que o robô manda (textos, enquetes, prévias de áudio); áudio tenta de novo se falhar
  const rawSend = sock.sendMessage.bind(sock)
  sock.sendMessage = async (jid, content, opts) => {
    const r = await (content?.audio ? retry(() => rawSend(jid, content, opts)) : rawSend(jid, content, opts))
    remember(r?.key?.id, r?.message)
    return r
  }
  sock.ev.on('creds.update', saveCreds)
  // robô adicionado a um grupo: se apresenta e explica o plano
  sock.ev.on('group-participants.update', (ev) => {
    groupMeta.delete(ev.id)
    // o robô entrou ou saiu: a lista de grupos do painel atualiza no próximo sinal de vida
    const me = botIds(sock)
    if ((ev.participants || []).some((p) => (typeof p === 'string' ? [p] : [p?.id, p?.phoneNumber, p?.lid]).filter(Boolean).some((j) => me.includes(String(j).split('@')[0].split(':')[0])))) groupInfoAt = 0
    groups.onParticipants(sock, ev, me).catch((e) => console.error('grupo:', e?.message))
  })
  // quem é adicionado a um grupo recebe "create" (não "add"): é assim que o robô fica sabendo
  // agenda do número: contatos da agenda, conversas e histórico que o WhatsApp manda
  sock.ev.on('contacts.upsert', (list) => noteContacts(list))
  sock.ev.on('contacts.update', (list) => noteContacts(list))
  sock.ev.on('messaging-history.set', (h) => { noteContacts(h?.contacts); noteContacts((h?.chats || []).map((c) => c?.id)) })
  sock.ev.on('chats.upsert', (list) => noteContacts((list || []).map((c) => c?.id)))
  sock.ev.on('groups.upsert', (list) => {
    groupInfoAt = 0
    for (const g of list || []) groups.onJoin(sock, g.id).catch((e) => console.error('grupo:', e?.message))
  })
  sock.ev.on('groups.update', (list) => list.forEach((g) => groupMeta.delete(g.id)))

  let pairingAsked = false
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (PAIR_NUMBER && !pairingAsked) {
        pairingAsked = true
        await sleep(2000)
        const code = await sock.requestPairingCode(PAIR_NUMBER)
        console.log(`\nNo celular do número ${PAIR_NUMBER}: WhatsApp > Aparelhos conectados > Conectar com número de telefone > digite: ${code}\n`)
      } else if (!PAIR_NUMBER) {
        console.log('\nEscaneie com o celular do número do robô (WhatsApp > Aparelhos conectados > Conectar um aparelho):\n')
        qrcode.generate(qr, { small: true })
      }
    }
    if (connection === 'open') {
      connected = true
      heartbeat()
      botSelf = sock.user?.id || ""
      currentSock = sock
      console.log(`Robô conectado como ${sock.user?.id}. Esperando pedidos…`)
      // figurinhas que ficaram pela metade (queda ou atualização): termina e manda, ou avisa
      if (!jobsResumed) {
        jobsResumed = true
        const jobs = pendingJobs()
        if (jobs.length) {
          console.log(`retomando ${jobs.length} figurinha(s) que ficaram pela metade (${restartReason()})`)
          setTimeout(() => {
            flow.resumeJobs(currentSock || sock, jobs.filter((j) => j.where === 'pv'))
            groups.resumeJobs(currentSock || sock, jobs.filter((j) => j.where === 'group'))
          }, 4000)
        }
      }
    }
    if (connection === 'close') {
      connected = false
      const status = lastDisconnect?.error?.output?.statusCode
      if (status === DisconnectReason.loggedOut) {
        // sessão inválida (pareamento falhou ou o aparelho foi removido no celular): começa do zero
        console.error('Sessão encerrada. Apagando a sessão e gerando um código novo em 5 s…')
        rmSync(AUTH_DIR, { recursive: true, force: true })
        setTimeout(start, 5000)
        return
      }
      const why = lastDisconnect?.error?.message || ''
      console.log(`Conexão caiu (código ${status ?? '?'}: ${why.slice(0, 120)}), reconectando…`)
      if (status === 403) console.error('O WhatsApp recusou o número (403): pode estar bloqueado/restrito. Abra o WhatsApp no celular do robô.')
      if (status === 440) console.error('Outra conexão com a mesma sessão derrubou esta (440): há outro robô ligado com o mesmo número.')
      // atenção: o código 500 também vem de quedas passageiras ("Stream Errored"); a sessão só é apagada
      // quando o WhatsApp diz que o aparelho foi desconectado (loggedOut, tratado acima)
      // muitas quedas seguidas: espera mais antes de tentar de novo
      failures = Date.now() - lastFail < 60_000 ? failures + 1 : 1
      lastFail = Date.now()
      setTimeout(start, Math.min(60_000, 3000 * failures))
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const m of messages) {
      // primeira mensagem de um contato novo costuma chegar antes ilegível ("aguardando mensagem"):
      // não marca como tratada; o WhatsApp reenvia em seguida, com o mesmo id, já legível
      if (!m.message || m.messageStubType) {
        if (m.messageStubType && !m.key.fromMe) {
          const why = (m.messageStubParameters || []).join(' | ').slice(0, 120)
          console.log(`mensagem ainda ilegível de ${m.key.remoteJid}${m.verifiedBizName ? ' (conta comercial)' : ''}${why ? ` [${why}]` : ''} (aguardando reenvio)`)
          if (type === 'notify') watchUnreadable(m)
        }
        continue
      }
      if (!m.key.fromMe) readable(m)
      const ts = Number(m.messageTimestamp || 0) * 1000
      const age = ts ? Date.now() - ts : 0
      // mensagens que chegaram com o robô desligado vêm como 'append': responde códigos se forem recentes
      if (type !== 'notify' && (!ts || age > 30 * 60 * 1000)) continue
      if (handled.has(m.key.id)) continue
      if (handled.size > 5000) handled.clear()
      handled.add(m.key.id)
      // reenvio de mensagem que estava ilegível pode vir como 'append': se for de agora, conversa normal
      const live = type === 'notify' || age < 3 * 60 * 1000
      handle(sock, m, live).catch((e) => console.error(e?.message))
    }
  })
}

start()
warmCutout()
setupTiktok()

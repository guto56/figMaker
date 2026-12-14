// Plano para grupos: o robô entra no grupo e todo mundo faz figurinha sem limite.
// Preço do painel (PRICES.group) por 30 dias, pago por Pix por qualquer membro (o tempo soma). Liberação pelo ID do grupo,
// só com o pagamento confirmado no Mercado Pago (o site confere). O 1º dia é grátis; sem plano, o robô não funciona no grupo.
//
// No grupo o robô só responde a quem chama: mídia com a legenda "fig", resposta a uma mídia com "fig",
// menção ao robô, ou os comandos "pagar", "plano" e "ajuda". Nada de enquetes nem conversa longa.
import { BufferJSON, downloadMediaMessage } from '@whiskeysockets/baileys'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { isOwner, isTesting, isUnlimited } from './limits.mjs'
import { STICKER_AUDIO_MAX, makeSticker, toStickerAudio } from './maker.mjs'
import { PRICES, brl } from './prices.mjs'
import { doneJob, reasonText, saveJob } from './jobs.mjs'

// preço vem do painel (PRICES.group), atualiza sem reiniciar
const groupPrice = () => brl(PRICES.group)
export let GROUP_FREE = Number(process.env.GROUP_FREE || 2) // grátis por pessoa por dia em grupo sem plano (separado do privado)
let GROUP_DAILY = Number(process.env.GROUP_DAILY || 150) // teto por grupo por dia (uso justo)
/** Ajustes do painel: grátis por pessoa no grupo e teto do grupo pago. */
export function setGroupConfig(c) {
  const f = Number(c?.groupFree)
  if (Number.isInteger(f) && f >= 0 && f <= 50) GROUP_FREE = f
  const d = Number(c?.groupDaily)
  if (Number.isInteger(d) && d >= 1 && d <= 2000) GROUP_DAILY = d
}
const MAX_MEDIA = 40 * 1024 * 1024
const DAY = 24 * 3600_000
const FILE = 'data/grupos.json'

/** Explicação para quem pergunta no privado. */
export const groupPitch = (botNumber) =>
  `👥 *Zapfig no seu grupo*\n` +
  `Todos fazem figurinha *sem limite*: *${groupPrice()} por 30 dias* (Pix).\n\n` +
  `1️⃣ Salve este número${botNumber ? ` (+${botNumber})` : ''}\n` +
  `2️⃣ No grupo: *Adicionar membro* → Zapfig\n` +
  `3️⃣ Lá, mande *pagar*\n\n` +
  `🎁 O 1º dia no grupo é grátis. Depois, só funciona com o plano.`

const USAGE =
  `📷 Foto, vídeo ou GIF com a legenda *fig*\n` +
  `↩️ Ou responda uma mídia com *fig*\n` +
  `✍️ *fig bom dia* coloca texto · vídeo vai com som`

const help = () =>
  `🤖 *Zapfig no grupo*\n${USAGE}\n\n` +
  `🔇 *fig sem som* · 📅 *fig plano* · 💠 *pagar* (${groupPrice()}/30 dias)`

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const gidOf = (jid) => String(jid || '').split('@')[0]
const digits = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '')
const brDate = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às')
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

// "fig", "/fig", "!figurinha bom dia", "sticker"…
const TRIGGER = /^\s*[!/#.]?\s*(?:fig|figu|figurinha|sticker|zapfig)\b[\s:,-]*([\s\S]*)$/i
const PAY = /^(?:pagar|pix|assinar|renovar|liberar|liberar grupo|pagar grupo|quero pagar)$/
const STATUS = /^(?:plano|status|validade|ate quando)$/
const HELPW = /^(?:ajuda|help|como usa|como funciona|comandos|menu)$/

function unwrap(msg) {
  let c = msg || {}
  for (let i = 0; i < 5; i++) {
    const inner = c.ephemeralMessage?.message || c.viewOnceMessage?.message || c.viewOnceMessageV2?.message || c.viewOnceMessageV2Extension?.message || c.documentWithCaptionMessage?.message || c.editedMessage?.message
    if (!inner) break
    c = inner
  }
  return c
}

const MEDIA_KEYS = ['imageMessage', 'videoMessage', 'stickerMessage', 'documentMessage']
/** Mídia de visualização única? locked = chegou sem a chave (o WhatsApp não libera para este aparelho). */
/** Formato de uma mensagem (só nomes de campos e tamanhos, sem conteúdo) para diagnóstico. */
export function shapeOf(o, depth = 0) {
  if (o == null || depth > 5) return String(o)
  if (Buffer.isBuffer(o) || o instanceof Uint8Array) return `bytes(${o.length})`
  if (typeof o !== 'object') return typeof o === 'string' ? `str(${o.length})` : typeof o
  return '{' + Object.keys(o).filter((k) => o[k] != null && k !== 'jpegThumbnail').map((k) => `${k}:${shapeOf(o[k], depth + 1)}`).join(',') + '}'
}

export function viewOnceInfo(message) {
  const raw = message || {}
  const wrapped = !!(raw.viewOnceMessage || raw.viewOnceMessageV2 || raw.viewOnceMessageV2Extension || raw.ephemeralMessage?.message?.viewOnceMessage || raw.ephemeralMessage?.message?.viewOnceMessageV2)
  const c = unwrap(raw)
  const inner = MEDIA_KEYS.map((k) => c[k]).find(Boolean)
  if (!wrapped && !inner?.viewOnce) return null
  return { locked: !inner || !inner.mediaKey || !Object.keys(inner.mediaKey).length || !(inner.directPath || inner.url) }
}

function mediaOf(c) {
  if (c.stickerMessage) return { type: 'sticker', ext: 'webp', animated: !!c.stickerMessage.isAnimated, size: Number(c.stickerMessage.fileLength || 0) }
  if (c.imageMessage) return { type: 'image', ext: 'jpg', size: Number(c.imageMessage.fileLength || 0) }
  if (c.videoMessage) return { type: c.videoMessage.gifPlayback ? 'gif' : 'video', ext: 'mp4', size: Number(c.videoMessage.fileLength || 0) }
  const d = c.documentMessage
  if (d?.mimetype?.startsWith('image/')) return { type: d.mimetype.includes('gif') ? 'gif' : 'image', ext: d.mimetype.split('/')[1].split(';')[0], size: Number(d.fileLength || 0) }
  if (d?.mimetype?.startsWith('video/')) return { type: 'video', ext: d.mimetype.split('/')[1].split(';')[0], size: Number(d.fileLength || 0) }
  return null
}

/** "fig bom dia" → texto embaixo; "fig de manhã / bom dia" → em cima e embaixo. */
export function textParts(raw) {
  let t = String(raw || '').replace(/@\d{5,}/g, '').trim()
  let mute = false
  if (/\bsem (som|audio|áudio)\b/i.test(t)) {
    mute = true
    t = t.replace(/\bsem (som|audio|áudio)\b/gi, '').trim()
  }
  t = t.slice(0, 80)
  const parts = t.split(/\s*(?:\n|\s\/\s)\s*/).filter(Boolean)
  if (parts.length >= 2) return { text: `${parts[0]}\n${parts.slice(1).join(' ')}`, textPosition: 'both', mute }
  return { text: t || null, textPosition: 'bottom', mute }
}

export function createGroups({ sendSticker, pix = null, grant = null, log = console, fetchMedia = null, chat = null }) {
  mkdirSync('data', { recursive: true })
  let st = { paid: {}, trial: {}, day: today(), made: {}, person: {}, told: {}, reminded: {}, expired: {} }
  try {
    st = { ...st, ...JSON.parse(readFileSync(FILE, 'utf8')) }
  } catch {
    /* primeiro uso */
  }
  const save = () => {
    try {
      writeFileSync(FILE, JSON.stringify(st))
    } catch {
      /* sem disco: fica na memória */
    }
  }
  const roll = () => {
    if (st.day !== today()) Object.assign(st, { day: today(), made: {}, person: {}, told: {} })
    st.person ||= {}
    st.told ||= {}
  }

  /** Lista do site (a cada sinal de vida): grupo → até quando. Fica a maior data. */
  function setGroups(map, trials) {
    if (!map || typeof map !== 'object') return
    let changed = false
    // grupos no 1º dia grátis (o site guarda): mudam os avisos de vencimento
    if (trials && typeof trials === 'object' && JSON.stringify(trials) !== JSON.stringify(st.trial)) {
      st.trial = { ...trials }
      changed = true
    }
    for (const [k, v] of Object.entries(map)) {
      const n = Number(v)
      // a liberação manual do dono pode encerrar antes da hora (data menor que a guardada)
      if (n && n !== st.paid[k]) {
        st.paid[k] = n
        changed = true
      }
    }
    if (changed) save()
  }
  const groupUntil = (gid) => st.paid[gidOf(gid)] || 0
  const isPaid = (gid) => groupUntil(gid) > Date.now()

  // citando a mensagem quando dá; se o WhatsApp recusar a citação (mensagem apagada, item-not-found), manda sem citar
  const send = (sock, jid, content, quoted) =>
    sock.sendMessage(jid, content, quoted ? { quoted } : undefined)
      .catch((e) => (quoted ? sock.sendMessage(jid, content) : Promise.reject(e)))
      .catch((e) => log.error?.('grupo: não mandei', e?.message))
  const say = (sock, jid, text, quoted) => send(sock, jid, { text }, quoted)

  /* ---------- Pix no grupo ---------- */
  const open = new Map() // grupo → cobrança aberta { id, expiresAt, timer, checking }

  async function startPix(sock, gid, payer, m, test = false) {
    if (!pix) return say(sock, gid, '⚠️ O pagamento por Pix ainda não está ligado.', m)
    const cur = open.get(gid)
    if (cur && Date.now() < cur.expiresAt) return say(sock, gid, '💠 O Pix do grupo já está aberto 👆 Pague com o código acima.', m)
    let rec
    try {
      rec = await pix.create(payer, test ? 'grouptest' : 'group', gid)
    } catch (e) {
      log.error?.('grupo pix', e?.message)
      return say(sock, gid, '⚠️ Não consegui gerar o Pix agora. Tente daqui a pouco.')
    }
    const price = `R$ ${Number(rec.amount).toFixed(2).replace('.', ',')}`
    const caption =
      `💠 *Pix de ${price}* · ${rec.label}\n\n` +
      '1️⃣ Copie o código abaixo (toque e segure → *Copiar*)\n' +
      '2️⃣ No banco: *Pix Copia e Cola* → cole e pague\n\n' +
      (isPaid(gid) ? `📅 Já liberado até ${brDate(groupUntil(gid))}: os 30 dias somam.\n` : '') +
      '✅ Quando cair, eu aviso aqui. Vale 30 min.'
    if (rec.qrBase64) await sock.sendMessage(gid, { image: Buffer.from(rec.qrBase64, 'base64'), caption }).catch(() => say(sock, gid, caption))
    else await say(sock, gid, caption)
    await say(sock, gid, rec.qr)
    const pay = { id: rec.id, expiresAt: rec.expiresAt, checking: false }
    pay.timer = setInterval(() => poll(sock, gid, pay).catch(() => {}), 5000)
    pay.timer.unref?.()
    open.set(gid, pay)
    log.log?.(`grupo ${gid}: pix ${rec.id} gerado (${rec.plan})`)
  }

  async function poll(sock, gid, pay) {
    if (pay.checking || open.get(gid) !== pay) return
    pay.checking = true
    try {
      const r = await pix.status(pay.id)
      if (r?.status === 'approved' && r.until) {
        clearInterval(pay.timer)
        open.delete(gid)
        st.paid[gidOf(gid)] = r.until
        delete st.expired[gidOf(gid)]
        save()
        log.log?.(`grupo ${gid}: pix aprovado ${pay.id}`)
        await say(sock, gid, `✅ *Pago!* Obrigado 💚\nGrupo liberado para *todos, sem limite*, até *${brDate(r.until)}* 🎉\n\n${USAGE}`)
        return
      }
      if (['rejected', 'cancelled', 'expired'].includes(r?.status) || Date.now() > pay.expiresAt + 10 * 60_000) {
        clearInterval(pay.timer)
        open.delete(gid)
        await say(sock, gid, '⏰ O Pix venceu. Para gerar outro, mande *pagar*.')
      }
    } finally {
      pay.checking = false
    }
  }

  /* ---------- figurinha ---------- */
  let queue = Promise.resolve()

  async function makeFrom(sock, gid, src, media, parts, m) {
    const data = await (fetchMedia || download)(sock, src)
    let input = { data, kind: media.type, ext: media.ext }
    // figurinha recebida vira imagem (ou GIF, se animada) para receber o texto
    if (media.type === 'sticker') {
      input = media.animated
        ? { data: await sharp(data, { animated: true, limitInputPixels: 40_000_000 }).gif().toBuffer(), kind: 'gif', ext: 'gif' }
        : { data: await sharp(data, { limitInputPixels: 40_000_000 }).png().toBuffer(), kind: 'image', ext: 'png' }
    }
    const fig = await makeSticker({ ...input, text: parts.text, textPosition: parts.textPosition })
    const ogg = media.type === 'video' && !parts.mute ? await toStickerAudio(data, media.ext, STICKER_AUDIO_MAX).catch(() => null) : null
    const user = m.key.participantAlt || m.key.participant || gid
    await sendSticker(sock, gid, { webp: fig.webp, kind: fig.kind, ogg, alt: user }, m)
    return { kind: fig.kind, sound: !!ogg }
  }

  async function download(sock, src) {
    const stream = await downloadMediaMessage(src, 'stream', {}, { reuploadRequest: sock.updateMediaMessage })
    const chunks = []
    let total = 0
    for await (const chunk of stream) {
      total += chunk.length
      if (total > MAX_MEDIA) {
        stream.destroy?.()
        throw new Error('arquivo grande demais')
      }
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }

  const personKey = (gid, who) => `${gidOf(gid)}|${digits(who)}`

  /** Grupo sem plano: o robô só funciona pago (o 1º dia é grátis). Avisa no máximo 1 vez por hora por grupo. */
  const paywallAt = new Map()
  async function paywall(sock, gid, m, botNumber) {
    if (Date.now() - (paywallAt.get(gid) || 0) < 3600_000) return
    paywallAt.set(gid, Date.now())
    await say(sock, gid,
      `🔒 O Zapfig só funciona no grupo com o plano.\n` +
      `💠 Mande *pagar*: *${groupPrice()} por 30 dias*, todo mundo usa sem limite.\n\n` +
      (botNumber ? `📲 Sozinho, no privado: wa.me/${botNumber}\n` : '') +
      `🌐 No site é à vontade: zapfig.site`, m)
  }
  /** Mexe no grupo? Grupo pago (ou no 1º dia grátis) e dono/sem limite. */
  const canUse = (gid, owner, who) => isPaid(gid) || (owner && !isTesting(who)) || isUnlimited(who)

  /** Pode fazer agora? Só grupo pago (com teto diário), dono ou número sem limite. Responde quando não pode. */
  async function allow(sock, gid, m, owner, who, botNumber) {
    const g = gidOf(gid)
    roll()
    // sem nenhum await antes de contar: quem passa já reserva a figurinha
    if ((owner && !isTesting(who)) || isUnlimited(who)) return count(gid, owner, who, false)
    if (isPaid(gid)) {
      if ((st.made[g] || 0) >= GROUP_DAILY) {
        await say(sock, gid, `⏸️ O grupo chegou a ${GROUP_DAILY} figurinhas hoje. Amanhã tem mais!`, m)
        return false
      }
      return count(gid, owner, who)
    }
    await paywall(sock, gid, m, botNumber)
    return false
  }

  function count(gid, owner, who, person = true) {
    const g = gidOf(gid)
    roll()
    st.made[g] = (st.made[g] || 0) + 1
    const k = person && !isPaid(gid) && !(owner && !isTesting(who)) ? personKey(gid, who) : null
    if (k) st.person[k] = (st.person[k] || 0) + 1
    save()
    return { day: st.day, g, k }
  }
  /** Desfaz a contagem de uma figurinha que falhou (se ainda for o mesmo dia). */
  function uncount(c) {
    roll()
    if (!c || c.day !== st.day) return
    if (st.made[c.g] > 0) st.made[c.g]--
    if (c.k && st.person[c.k] > 0) st.person[c.k]--
    save()
  }

  /* ---------- papo com IA (quando chamam o robô com @ ou respondem a ele) ---------- */
  const talk = new Map() // grupo → últimas falas [{ who, text }] (só na memória)
  const chatUse = new Map() // grupo/pessoa → horários das respostas
  const tired = new Map() // grupo → quando avisou que cansou
  function remember(gid, who, text) {
    const t = String(text || '').trim()
    if (!t) return
    const list = talk.get(gid) || []
    list.push({ who: String(who || 'alguém').slice(0, 24), text: t.slice(0, 240) })
    if (list.length > 10) list.splice(0, list.length - 10)
    talk.set(gid, list)
    if (talk.size > 500) talk.delete(talk.keys().next().value)
  }
  // por grupo: 20 por hora e 80 por dia; por pessoa: 5 a cada 5 minutos
  function chatAllowed(gid, who) {
    const now = Date.now()
    const use = (k, win) => (chatUse.get(k) || []).filter((t) => now - t < win)
    const gh = use(`g${gid}`, DAY)
    const ph = use(`p${gid}|${digits(who)}`, 5 * 60_000)
    if (ph.length >= 5 || gh.length >= 80 || gh.filter((t) => now - t < 3600_000).length >= 20) return false
    chatUse.set(`g${gid}`, [...gh, now])
    chatUse.set(`p${gid}|${digits(who)}`, [...ph, now])
    if (chatUse.size > 2000) chatUse.delete(chatUse.keys().next().value)
    return true
  }
  async function chatReply(sock, gid, m, who, name, text) {
    if (!chatAllowed(gid, who)) {
      if (Date.now() - (tired.get(gid) || 0) > 3600_000) {
        tired.set(gid, Date.now())
        await say(sock, gid, '😮‍💨 Falei demais por agora, daqui a pouco eu volto pro papo! Figurinha continua: *fig*', m)
      }
      return
    }
    await sock.sendPresenceUpdate('composing', gid).catch(() => {})
    const history = (talk.get(gid) || []).slice(0, -1) // a última é a própria pergunta
    const reply = await chat(text, history, name).catch(() => null)
    await sock.sendPresenceUpdate('paused', gid).catch(() => {})
    if (!reply) return say(sock, gid, '🤖 Deu um branco aqui, tenta de novo daqui a pouco.', m)
    remember(gid, 'Zapfig', reply)
    await say(sock, gid, reply, m)
  }

  /* ---------- anti-spam (só texto dirigido ao robô; mídia com fig segue o limite normal) ---------- */
  const spam = new Map() // grupo|pessoa → { last, hits: [], muteUntil, usageAt }
  /** true = ignorar. Rajada (2 mensagens em menos de 1 s), mais de 6 em 1 minuto (cala 5 min). */
  function flooding(gid, who) {
    const k = `${gidOf(gid)}|${digits(who)}`
    const now = Date.now()
    const e = spam.get(k) || { last: 0, hits: [], muteUntil: 0, usageAt: 0 }
    spam.set(k, e)
    if (spam.size > 5000) spam.delete(spam.keys().next().value)
    const burst = now - e.last < 1000
    e.last = now
    e.hits = e.hits.filter((t) => now - t < 60_000)
    e.hits.push(now)
    if (e.hits.length > 6) e.muteUntil = now + 5 * 60_000
    return burst || now < e.muteUntil
  }
  /** A explicação de uso vai uma vez por minuto para a mesma pessoa. */
  function usageOnce(gid, who) {
    const e = spam.get(`${gidOf(gid)}|${digits(who)}`)
    if (!e) return true
    if (Date.now() - e.usageAt < 60_000) return false
    e.usageAt = Date.now()
    return true
  }

  /* ---------- mensagens do grupo ---------- */
  async function handle(sock, m, botIds) {
    const gid = m.key.remoteJid
    const c = unwrap(m.message)
    const own = mediaOf(c)
    const body = String(c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || c.documentMessage?.caption || '')
    const ctx = c.extendedTextMessage?.contextInfo || c.imageMessage?.contextInfo || c.videoMessage?.contextInfo || c.stickerMessage?.contextInfo || {}
    const mentioned = (ctx.mentionedJid || []).some((j) => botIds.includes(digits(j)))
    const sender = m.key.participantAlt || m.key.participant || ''
    const owner = isOwner(sender) || isOwner(m.key.participant || '')
    const plain = norm(body.replace(/@\d{5,}/g, ''))
    const trig = body.match(TRIGGER)
    const rest = trig ? trig[1] : mentioned ? body.replace(/@\d{5,}/g, '') : null
    const cmd = norm(rest ?? body.replace(/@\d{5,}/g, ''))

    // comandos depois do gatilho/menção ("fig pix", "@Zapfig plano"); sozinhos só os que ninguém diz à toa
    const called = rest !== null
    // texto dirigido ao robô (sem mídia própria): anti-spam por pessoa
    const toBot = called || /^(?:pagar|renovar|assinar)(?: zapfig)?$/.test(plain) || plain === 'plano zapfig' || (botIds.includes(digits(ctx.participant)) && !!ctx.quotedMessage)
    const quotesMedia = !!(ctx.quotedMessage && mediaOf(unwrap(ctx.quotedMessage)))
    if (toBot && !own && !quotesMedia && process.env.GROUP_ANTISPAM !== 'off' && flooding(gid, sender || gid)) return
    if ((called && PAY.test(cmd)) || /^(?:pagar|renovar|assinar)(?: zapfig)?$/.test(plain) || (owner && /^pagar teste$/.test(cmd))) return startPix(sock, gid, sender || gid, m, cmd === 'pagar teste')
    if ((called && STATUS.test(cmd)) || plain === 'plano zapfig') {
      if (isPaid(gid)) return say(sock, gid, `✅ Liberado até *${brDate(groupUntil(gid))}*. Para somar 30 dias: *pagar*`, m)
      return say(sock, gid, `📅 O grupo está sem plano: o robô não funciona aqui.\n💠 Todos sem limite: *${groupPrice()} por 30 dias*. Mande *pagar*.`, m)
    }
    if (owner) {
      const g = (called ? cmd : '').match(/^(?:liberar|ativar) (?:grupo )?(\d{1,3})(?: dias?)?$/)
      const stop = called && /^(?:encerrar|desativar) grupo$/.test(cmd)
      if ((g || stop) && grant) {
        const until = await grant(gid, stop ? -1 : Number(g[1])).catch(() => null)
        if (!until) return say(sock, gid, '⚠️ Não consegui mudar o plano agora.', m)
        st.paid[gidOf(gid)] = until
        save()
        return say(sock, gid, stop ? '⏹️ Plano do grupo encerrado.' : `✅ Grupo liberado até *${brDate(until)}*.`, m)
      }
    }
    // papo: guarda as últimas falas do grupo (só texto, só na memória) para a IA entender a conversa
    const name = String(m.pushName || '').replace(/[<>\n]/g, '').slice(0, 24) || 'alguém'
    const said = body.replace(/@\d{5,}/g, '').trim()
    if (said && !own) remember(gid, name, said)
    // respondendo a uma fala do robô (texto, não figurinha) sem "fig": continua o papo
    const quotedBot = botIds.includes(digits(ctx.participant)) && ctx.quotedMessage && !mediaOf(unwrap(ctx.quotedMessage))
    if (chat && !trig && !own && said && quotedBot && !called) return canUse(gid, owner, sender || gid) ? chatReply(sock, gid, m, sender || gid, name, said) : paywall(sock, gid, m, botIds[0])
    if (!called) return // conversa normal do grupo: o robô fica quieto
    if (HELPW.test(cmd)) return say(sock, gid, help(), m)
    // grupo sem plano (passou o 1º dia grátis): nem figurinha nem papo
    if (!canUse(gid, owner, sender || gid)) return paywall(sock, gid, m, botIds[0])
    // chamado com @ sem mídia (nem própria nem respondida): papo com IA
    const quotedMedia = ctx.quotedMessage ? mediaOf(unwrap(ctx.quotedMessage)) : null
    if (chat && mentioned && !trig && !own && !quotedMedia) return canUse(gid, owner, sender || gid) ? chatReply(sock, gid, m, sender || gid, name, said || '(só me chamou, sem dizer nada)') : paywall(sock, gid, m, botIds[0])

    // a mídia é a própria mensagem ou a que foi respondida
    let src = null
    let media = null
    if (own) {
      src = m
      media = own
    } else if (ctx.quotedMessage) {
      const q = unwrap(ctx.quotedMessage)
      media = mediaOf(q)
      if (media) src = { key: { remoteJid: gid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false }, message: ctx.quotedMessage }
    }
    if (!media) return process.env.GROUP_ANTISPAM === 'off' || usageOnce(gid, sender || gid) ? say(sock, gid, USAGE, m) : undefined
    // visualização única trancada: o WhatsApp não manda a foto para aparelhos conectados
    const vo = viewOnceInfo(src.message)
    if (vo) log.log?.(`grupo ${gid}: visualização única ${vo.locked ? 'sem chave' : 'aberta'} ${shapeOf(src.message).slice(0, 600)}`)
    if (vo?.locked) return say(sock, gid, '👁️ Essa é de *visualização única* e o WhatsApp não me deixou abrir. Mande de novo sem a visualização única, com *fig*.', m)
    if (media.size > MAX_MEDIA) return say(sock, gid, '📦 Arquivo grande demais. Mande um vídeo mais curto.', m)
    // confere e já conta na mesma hora (várias mídias de uma vez não passam do limite); devolve se falhar
    const counted = await allow(sock, gid, m, owner, sender || gid, botIds[0])
    if (!counted) return

    const parts = textParts(rest)
    // guardada no disco: se o robô cair ou atualizar no meio, termina ao voltar
    const jobId = saveJob({ where: 'group', gid, src: JSON.stringify(src, BufferJSON.replacer), m: JSON.stringify(m, BufferJSON.replacer), media, parts, counted })
    const job = queue.then(async () => {
      try {
        await sock.sendPresenceUpdate('composing', gid).catch(() => {})
        const r = await makeFrom(sock, gid, src, media, parts, m)
        log.log?.(`grupo ${gid}: figurinha (${r.kind}${r.sound ? ', com som' : ''})`)
      } catch (e) {
        uncount(counted)
        log.error?.(`grupo ${gid}: falhou`, e?.message)
        await say(sock, gid, '😕 Não consegui fazer essa. Tente outra foto ou vídeo.', m)
      } finally {
        doneJob(jobId)
        await sock.sendPresenceUpdate('paused', gid).catch(() => {})
      }
    })
    queue = job.catch(() => {})
    return job
  }

  /** Figurinhas de grupo que ficaram pela metade quando o robô caiu ou foi atualizado. */
  function resumeJobs(sock, jobs) {
    for (const j of jobs) {
      const job = queue.then(async () => {
        const why = reasonText()
        const Why = why[0].toUpperCase() + why.slice(1)
        let m = null
        try {
          m = JSON.parse(j.m, BufferJSON.reviver)
          if (!j.fresh) throw new Error('antiga demais')
          const src = JSON.parse(j.src, BufferJSON.reviver)
          await sock.sendPresenceUpdate('composing', j.gid).catch(() => {})
          await say(sock, j.gid, `🔄 Voltei! ${Why} enquanto fazia esta 👇`, m)
          await makeFrom(sock, j.gid, src, j.media, j.parts || {}, m)
          log.log?.(`grupo ${j.gid}: figurinha retomada depois de reiniciar`)
        } catch (e) {
          uncount(j.counted)
          log.error?.(`grupo ${j.gid}: retomar falhou`, e?.message)
          await say(sock, j.gid, `⚠️ ${Why} enquanto fazia essa figurinha e não consegui terminar. Mande de novo com *fig* 🙏`, m || undefined)
        } finally {
          doneJob(j.id)
          await sock.sendPresenceUpdate('paused', j.gid).catch(() => {})
        }
      })
      queue = job.catch(() => {})
    }
  }

  /** Robô adicionado a um grupo: se apresenta. */
  async function onParticipants(sock, ev, botIds) {
    if (ev?.action !== 'add') return
    const ids = (ev.participants || []).flatMap((p) => (typeof p === 'string' ? [p] : [p?.id, p?.phoneNumber, p?.lid]).filter(Boolean).map(digits))
    if (!ids.some((d) => botIds.includes(d))) return
    return onJoin(sock, ev.id)
  }

  /** Robô entrou no grupo (adicionado agora ou grupo criado com ele): boas-vindas uma vez. */
  async function onJoin(sock, gid) {
    if (!gid || !String(gid).endsWith('@g.us')) return
    const g = gidOf(gid)
    // o mesmo ingresso pode chegar por dois eventos (e de novo ao reconectar)
    if (Date.now() - (st.welcomed?.[g] || 0) < 6 * 3600_000) return
    st.welcomed = { ...(st.welcomed || {}), [g]: Date.now() }
    save()
    log.log?.(`grupo ${gid}: robô adicionado`)
    // 1º dia grátis para todos (uma vez por grupo; o site confere)
    let trial = 0
    if (!isPaid(gid) && grant && !st.trial[gidOf(gid)]) {
      trial = await grant(gid, 1, true).catch(() => 0)
      if (trial) {
        st.paid[gidOf(gid)] = trial
        st.trial[gidOf(gid)] = trial
        save()
        log.log?.(`grupo ${gid}: 1º dia grátis`)
      }
    }
    // dia grátis: sem aviso; depois, quem bater o limite recebe a mensagem de sempre
    if (trial) return say(sock, gid, `👋 Oi! Sou o *Zapfig*, faço figurinhas aqui no grupo.\n\n${USAGE}\n\n🎁 Hoje é grátis pra todo mundo! Depois, o plano é *${groupPrice()} por 30 dias* (mande *pagar*).`)
    const status = isPaid(gid)
        ? `✅ Grupo liberado até *${brDate(groupUntil(gid))}*.`
        : `🔒 Para usar aqui, mande *pagar*: *${groupPrice()} por 30 dias*, todo mundo sem limite.`
    await say(sock, gid, `👋 Oi! Sou o *Zapfig*, faço figurinhas aqui no grupo.\n\n${USAGE}\n\n${status}`)
  }

  /** De hora em hora: avisa quem vai vencer (3 dias antes, uma vez por dia) e quem venceu. */
  async function tick(sock) {
    if (!sock) return
    const now = Date.now()
    for (const [g, until] of Object.entries(st.paid)) {
      const gid = `${g}@g.us`
      const left = until - now
      // dia grátis: sem lembrete de vencimento; no fim, avisa como fica
      // dia grátis: sem lembrete; no fim avisa que agora precisa do plano
      if (st.trial[g] && st.trial[g] === until) {
        if (left <= 0 && left > -2 * DAY && st.expired[g] !== until) {
          st.expired[g] = until
          save()
          await say(sock, gid, `⏰ Acabou o dia grátis do Zapfig no grupo.\n💠 Para continuar usando: *pagar* (${groupPrice()} por 30 dias, todo mundo sem limite)`)
        }
        continue
      }
      if (left > 0 && left <= 3 * DAY && st.reminded[g] !== today()) {
        st.reminded[g] = today()
        save()
        const days = Math.ceil(left / DAY)
        await say(sock, gid, `⏳ O plano do grupo vence ${days <= 1 ? '*amanhã*' : `em *${days} dias*`} (${brDate(until)}).\n💠 Para renovar: *pagar* (${groupPrice()}, soma 30 dias)`)
      } else if (left <= 0 && left > -2 * DAY && st.expired[g] !== until) {
        st.expired[g] = until
        save()
        await say(sock, gid, `⏰ O plano do grupo venceu.\n💠 Para voltar: *pagar* (${groupPrice()}/30 dias)`)
      }
    }
  }

  return { handle, resumeJobs, onParticipants, onJoin, tick, setGroups, isPaid, groupUntil, textParts }
}

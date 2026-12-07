// Plano para grupos: o robô entra no grupo e todo mundo faz figurinha sem limite.
// R$ 9,90 por 30 dias, pago por Pix por qualquer membro (o tempo soma). Liberação pelo ID do grupo,
// só com o pagamento confirmado no Mercado Pago (o site confere). Sem plano: 3 figurinhas grátis por grupo.
//
// No grupo o robô só responde a quem chama: mídia com a legenda "fig", resposta a uma mídia com "fig",
// menção ao robô, ou os comandos "pagar", "plano" e "ajuda". Nada de enquetes nem conversa longa.
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { isOwner } from './limits.mjs'
import { STICKER_AUDIO_MAX, makeSticker, toStickerAudio } from './maker.mjs'

export const GROUP_PRICE = 'R$ 9,90'
export const GROUP_TRIAL = Number(process.env.GROUP_TRIAL || 3) // figurinhas grátis por grupo, para testar
const GROUP_DAILY = Number(process.env.GROUP_DAILY || 150) // teto por grupo por dia (uso justo)
const MAX_MEDIA = 40 * 1024 * 1024
const DAY = 24 * 3600_000
const FILE = 'data/grupos.json'

/** Explicação para quem pergunta no privado. */
export const groupPitch = (botNumber) =>
  `👥 *Zapfig no seu grupo*\n\n` +
  `Todo mundo do grupo faz figurinha *sem limite*, direto na conversa.\n` +
  `💠 *${GROUP_PRICE} por 30 dias*, por Pix. Qualquer membro pode pagar, e o tempo soma.\n\n` +
  `*Como colocar:*\n` +
  `1️⃣ Salve este número nos contatos${botNumber ? ` (+${botNumber})` : ''}\n` +
  `2️⃣ No grupo: *Dados do grupo → Adicionar membro* → escolha o Zapfig\n` +
  `3️⃣ Lá no grupo, mande *pagar* que eu gero o Pix\n\n` +
  `🎁 Antes de pagar, o grupo ganha ${GROUP_TRIAL} figurinhas grátis para testar.`

const HELP =
  `🤖 *Zapfig no grupo*\n\n` +
  `📷 Mande foto, vídeo ou GIF com a legenda *fig*\n` +
  `↩️ Ou responda a uma foto, vídeo ou figurinha com *fig*\n` +
  `✍️ *fig bom dia* → coloca "bom dia" na figurinha\n` +
  `🔊 Vídeo vai com o som dele (*fig sem som* para tirar)\n\n` +
  `💠 *pagar* → libera o grupo (${GROUP_PRICE} por 30 dias)\n` +
  `📅 *fig plano* → até quando está liberado`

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
    const inner = c.ephemeralMessage?.message || c.viewOnceMessage?.message || c.viewOnceMessageV2?.message || c.documentWithCaptionMessage?.message || c.editedMessage?.message
    if (!inner) break
    c = inner
  }
  return c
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

export function createGroups({ sendSticker, pix = null, grant = null, log = console, fetchMedia = null }) {
  mkdirSync('data', { recursive: true })
  let st = { paid: {}, trial: {}, day: today(), made: {}, reminded: {}, expired: {}, offered: {} }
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
    if (st.day !== today()) Object.assign(st, { day: today(), made: {} })
  }

  /** Lista do site (a cada sinal de vida): grupo → até quando. Fica a maior data. */
  function setGroups(map) {
    if (!map || typeof map !== 'object') return
    let changed = false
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

  const say = (sock, jid, text, quoted) => sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined).catch((e) => log.error?.('grupo: não mandei', e?.message))

  /* ---------- Pix no grupo ---------- */
  const open = new Map() // grupo → cobrança aberta { id, expiresAt, timer, checking }

  async function startPix(sock, gid, payer, m, test = false) {
    if (!pix) return say(sock, gid, '⚠️ O pagamento por Pix ainda não está ligado.', m)
    const cur = open.get(gid)
    if (cur && Date.now() < cur.expiresAt) return say(sock, gid, '💠 O Pix do grupo já está aberto 👆\nCopie o código da mensagem acima e pague no app do banco.', m)
    await say(sock, gid, '💠 Gerando o Pix do grupo…')
    let rec
    try {
      rec = await pix.create(payer, test ? 'grouptest' : 'group', gid)
    } catch (e) {
      log.error?.('grupo pix', e?.message)
      return say(sock, gid, '⚠️ Não consegui gerar o Pix agora. Tente de novo em alguns minutos.')
    }
    const price = `R$ ${Number(rec.amount).toFixed(2).replace('.', ',')}`
    const caption =
      `💠 *Pix de ${price}* · ${rec.label}\n\n` +
      '1️⃣ Toque e segure no código da próxima mensagem → *Copiar*\n' +
      '2️⃣ No app do banco: *Pix → Pix Copia e Cola*\n' +
      '3️⃣ Cole e pague\n\n' +
      (isPaid(gid) ? `📅 O grupo já está liberado até *${brDate(groupUntil(gid))}*: os 30 dias são somados.\n` : '') +
      '✅ Assim que cair, eu aviso aqui no grupo. O código vale 30 minutos.'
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
        await say(sock, gid, `✅ *Pagamento confirmado!* Obrigado 💚\n\nO Zapfig está liberado para *todos do grupo, sem limite*, até *${brDate(r.until)}* 🎉\n\n` + HELP)
        return
      }
      if (['rejected', 'cancelled', 'expired'].includes(r?.status) || Date.now() > pay.expiresAt + 10 * 60_000) {
        clearInterval(pay.timer)
        open.delete(gid)
        await say(sock, gid, '⏰ O Pix do grupo venceu sem pagamento.\nSe quiser, mande *pagar* para gerar outro.')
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

  /** Pode fazer agora? Grupo pago (com teto diário) ou ainda nas grátis. Responde quando não pode. */
  async function allow(sock, gid, m, owner) {
    const g = gidOf(gid)
    roll()
    if (owner) return true
    if (isPaid(gid)) {
      if ((st.made[g] || 0) >= GROUP_DAILY) {
        await say(sock, gid, `⏸️ O grupo já fez ${GROUP_DAILY} figurinhas hoje (limite de uso justo). Amanhã tem mais!`, m)
        return false
      }
      return true
    }
    if ((st.trial[g] || 0) < GROUP_TRIAL) return true
    // sem plano e sem grátis: oferece, no máximo a cada 30 minutos
    if (Date.now() - (st.offered[g] || 0) > 30 * 60_000) {
      st.offered[g] = Date.now()
      save()
      const ended = groupUntil(gid) && !isPaid(gid)
      await say(sock, gid,
        (ended ? '⏰ O plano do Zapfig neste grupo venceu.\n\n' : `🎁 As ${GROUP_TRIAL} figurinhas grátis do grupo acabaram.\n\n`) +
        `💠 Para liberar para *todos, sem limite*: *${GROUP_PRICE} por 30 dias*.\nQualquer um manda *pagar* aqui que eu gero o Pix.`, m)
    }
    return false
  }

  function count(gid, owner) {
    const g = gidOf(gid)
    roll()
    st.made[g] = (st.made[g] || 0) + 1
    if (!isPaid(gid) && !owner) st.trial[g] = (st.trial[g] || 0) + 1
    save()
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
    if ((called && PAY.test(cmd)) || /^(?:pagar|renovar|assinar)(?: zapfig)?$/.test(plain) || (owner && /^pagar teste$/.test(cmd))) return startPix(sock, gid, sender || gid, m, cmd === 'pagar teste')
    if ((called && STATUS.test(cmd)) || plain === 'plano zapfig') {
      const g = gidOf(gid)
      if (isPaid(gid)) return say(sock, gid, `✅ Grupo liberado, sem limite, até *${brDate(groupUntil(gid))}*.\nPara somar mais 30 dias: *pagar*`, m)
      const left = Math.max(0, GROUP_TRIAL - (st.trial[g] || 0))
      return say(sock, gid, `📅 Este grupo não tem plano${left ? ` (ainda tem ${left} grátis)` : ''}.\n💠 ${GROUP_PRICE} por 30 dias, todos sem limite: mande *pagar*`, m)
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
    if (!called) return // conversa normal do grupo: o robô fica quieto
    if (HELPW.test(cmd)) return say(sock, gid, HELP, m)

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
    if (!media) return say(sock, gid, '📷 Mande uma foto, vídeo ou GIF com a legenda *fig*, ou responda a uma mídia com *fig*.', m)
    if (media.size > MAX_MEDIA) return say(sock, gid, '📦 Arquivo grande demais. Mande um vídeo mais curto.', m)
    if (!(await allow(sock, gid, m, owner))) return

    const parts = textParts(rest)
    const job = queue.then(async () => {
      try {
        await sock.sendPresenceUpdate('composing', gid).catch(() => {})
        const r = await makeFrom(sock, gid, src, media, parts, m)
        count(gid, owner)
        log.log?.(`grupo ${gid}: figurinha (${r.kind}${r.sound ? ', com som' : ''})`)
        const g = gidOf(gid)
        if (!isPaid(gid) && !owner) {
          const left = Math.max(0, GROUP_TRIAL - (st.trial[g] || 0))
          if (left === 0) await say(sock, gid, `🎁 Essa foi a última grátis do grupo.\n💠 Para liberar para todos, sem limite: *${GROUP_PRICE} por 30 dias*. Mande *pagar*.`)
          else if (left === GROUP_TRIAL - 1) await say(sock, gid, `🎁 Teste grátis: faltam ${left} figurinhas para o grupo.\n💠 Sem limite para todos: *${GROUP_PRICE} por 30 dias* (mande *pagar*).`)
        }
      } catch (e) {
        log.error?.(`grupo ${gid}: falhou`, e?.message)
        await say(sock, gid, '😕 Não consegui fazer essa figurinha. Tente outra foto ou vídeo.', m)
      } finally {
        await sock.sendPresenceUpdate('paused', gid).catch(() => {})
      }
    })
    queue = job.catch(() => {})
    return job
  }

  /** Robô adicionado a um grupo: se apresenta. */
  async function onParticipants(sock, ev, botIds) {
    if (ev?.action !== 'add') return
    const ids = (ev.participants || []).map((p) => digits(typeof p === 'string' ? p : p?.id || p?.phoneNumber || ''))
    if (!ids.some((d) => botIds.includes(d))) return
    const gid = ev.id
    log.log?.(`grupo ${gid}: robô adicionado`)
    const status = isPaid(gid)
      ? `✅ Este grupo já está liberado até *${brDate(groupUntil(gid))}*.`
      : `🎁 O grupo tem *${GROUP_TRIAL} figurinhas grátis* para testar.\n💠 Para liberar para *todos, sem limite*: *${GROUP_PRICE} por 30 dias*. Qualquer um manda *pagar* aqui.`
    await say(sock, gid, `👋 Oi, grupo! Sou o *Zapfig* e faço figurinhas aqui mesmo.\n\n${HELP.split('\n\n')[1]}\n\n${status}`)
  }

  /** De hora em hora: avisa quem vai vencer (3 dias antes, uma vez por dia) e quem venceu. */
  async function tick(sock) {
    if (!sock) return
    const now = Date.now()
    for (const [g, until] of Object.entries(st.paid)) {
      const gid = `${g}@g.us`
      const left = until - now
      if (left > 0 && left <= 3 * DAY && st.reminded[g] !== today()) {
        st.reminded[g] = today()
        save()
        const days = Math.ceil(left / DAY)
        await say(sock, gid, `⏳ O Zapfig deste grupo vence ${days <= 1 ? '*amanhã*' : `em *${days} dias*`} (${brDate(until)}).\n💠 Para continuar sem limite: mande *pagar* (${GROUP_PRICE}, os 30 dias são somados).`)
      } else if (left <= 0 && left > -2 * DAY && st.expired[g] !== until) {
        st.expired[g] = until
        save()
        await say(sock, gid, `⏰ O plano do Zapfig neste grupo venceu.\n💠 Para voltar a fazer figurinhas sem limite: mande *pagar* (${GROUP_PRICE} por 30 dias).`)
      }
    }
  }

  return { handle, onParticipants, tick, setGroups, isPaid, groupUntil, textParts }
}

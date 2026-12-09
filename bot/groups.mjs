// Plano para grupos: o robô entra no grupo e todo mundo faz figurinha sem limite.
// R$ 9,90 por 30 dias, pago por Pix por qualquer membro (o tempo soma). Liberação pelo ID do grupo,
// só com o pagamento confirmado no Mercado Pago (o site confere). Sem plano: 2 figurinhas grátis por pessoa por dia no grupo.
//
// No grupo o robô só responde a quem chama: mídia com a legenda "fig", resposta a uma mídia com "fig",
// menção ao robô, ou os comandos "pagar", "plano" e "ajuda". Nada de enquetes nem conversa longa.
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { isOwner, isTesting, isUnlimited } from './limits.mjs'
import { STICKER_AUDIO_MAX, makeSticker, toStickerAudio } from './maker.mjs'
import { PRICES, brl } from './prices.mjs'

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
  `🎁 Sem pagar, cada pessoa do grupo faz ${GROUP_FREE} por dia.`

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

  /** Pode fazer agora? Grupo pago (com teto diário) ou a pessoa ainda tem as grátis do dia. Responde quando não pode. */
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
    const k = personKey(gid, who)
    if ((st.person[k] || 0) < GROUP_FREE) return count(gid, owner, who)
    // acabaram as grátis dela hoje: avisa marcando a pessoa, uma vez por dia
    if (!st.told[k]) {
      st.told[k] = 1
      save()
      const tag = m.key.participant || who
      await send(sock, gid, {
        text: `@${digits(tag)} acabaram suas ${GROUP_FREE} grátis de hoje no grupo 😅\n\n` +
          `Pra continuar agora:\n` +
          (botNumber ? `📲 No privado: wa.me/${botNumber}\n` : '') +
          `🌐 No site: zapfig.site\n\n` +
          `👥 Grupo todo sem limite: mande *pagar* (${groupPrice()}/mês)`,
        mentions: [tag],
      }, m)
    }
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
      if (isPaid(gid)) return say(sock, gid, `✅ Liberado até *${brDate(groupUntil(gid))}*. Para somar 30 dias: *pagar*`, m)
      roll()
      const left = Math.max(0, GROUP_FREE - (st.person[personKey(gid, sender)] || 0))
      return say(sock, gid, `📅 Sem plano: cada pessoa faz ${GROUP_FREE} por dia (você ainda tem ${left}).\n💠 Todos sem limite: *${groupPrice()} por 30 dias*. Mande *pagar*.`, m)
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
    if (HELPW.test(cmd)) return say(sock, gid, help(), m)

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
    if (!media) return say(sock, gid, USAGE, m)
    if (media.size > MAX_MEDIA) return say(sock, gid, '📦 Arquivo grande demais. Mande um vídeo mais curto.', m)
    // confere e já conta na mesma hora (várias mídias de uma vez não passam do limite); devolve se falhar
    const counted = await allow(sock, gid, m, owner, sender || gid, botIds[0])
    if (!counted) return

    const parts = textParts(rest)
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
        await sock.sendPresenceUpdate('paused', gid).catch(() => {})
      }
    })
    queue = job.catch(() => {})
    return job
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
    if (trial) return say(sock, gid, `👋 Oi! Sou o *Zapfig*, faço figurinhas aqui no grupo.\n\n${USAGE}`)
    const status = isPaid(gid)
        ? `✅ Grupo liberado até *${brDate(groupUntil(gid))}*.`
        : `🎁 Cada pessoa faz ${GROUP_FREE} grátis por dia · todos sem limite: *${groupPrice()}/30 dias* (mande *pagar*)`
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
      if (st.trial[g] && st.trial[g] === until) continue // dia grátis: sem lembrete nem aviso de fim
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

  return { handle, onParticipants, onJoin, tick, setGroups, isPaid, groupUntil, textParts }
}

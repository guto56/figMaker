// Conversa para criar figurinha direto no WhatsApp:
// foto/vídeo/GIF → texto? (digitado direto) → som? (meu áudio ou som de meme digitado, com prévia) → figurinha.
// No limite do dia: continuar no site (grátis) ou Pix para ficar sem limite.
// As escolhas são feitas tocando em enquetes (responder com o número ou o texto da opção também vale, sem anunciar).
import { downloadMediaMessage, jidNormalizedUser } from '@whiskeysockets/baileys'
import sharp from 'sharp'
import { DAILY_LIMIT, consume, paidUntil, remaining, setPaid } from './limits.mjs'
import { PRICES, brl } from './prices.mjs'
import { cutoutAvailable, removeBackground } from './cutout.mjs'
import { tiktokDownload } from './tiktok.mjs'
import { STICKER_AUDIO_MAX, makeSticker, toSpeechMp3, toStickerAudio, uniqueOgg } from './maker.mjs'
import { readVote, sendPoll } from './polls.mjs'
import { track } from './users.mjs'
import { groupPitch, shapeOf, viewOnceInfo } from './groups.mjs'
import { doneJob, reasonText, saveJob } from './jobs.mjs'

const SITE = (process.env.ZAPFIG_API || 'https://zapfig.site').replace(/\/$/, '')
const SESSION_MS = 10 * 60 * 1000
const MAX_MEDIA = 25 * 1024 * 1024

const OPT = {
  keepBg: '➡️ Não, manter a foto',
  cutBg: '✂️ Sim, tirar o fundo',
  cutOk: '✅ Sim, ficou bom',
  cutUndo: '↩️ Não, usar a foto inteira',
  textYes: '✍️ Sim',
  noText: '➡️ Não',
  textBottom: '⬇️ Embaixo',
  textTop: '⬆️ Em cima',
  textBoth: '↕️ Em cima e embaixo',
  noSound: '🔇 Sem som',
  myAudio: '🎤 Enviar som',
  videoSound: '🎬 Som do vídeo',
  memeSound: '🔎 Pesquisar som',
  ok: '✅ Sim, gerar figurinha',
  otherAudio: '🔁 Enviar outro',
  nextSound: '🔁 Outro parecido',
  typeSound: '✍️ Digitar outro nome',
  moreSounds: '➡️ Mais 3 sons',
  resend: '🔁 Não tocou? Mandar de novo',
  useAsIs: '⚡ Usar assim (vídeo + som dele)',
  edit: '✏️ Editar (texto e som)',
  back: '⬅️ Voltar',
  useMine: '📷 Minha foto ou vídeo',
  findMedia: '🔎 Pesquisar imagem ou vídeo',
  findImage: '🖼️ Imagem',
  findVideo: '🎬 Vídeo (com som)',
  moreResults: '🔁 Mais resultados',
  newSearch: '✍️ Outra busca',
  aiMeme: '😂 Meme com IA',
  aiDraw: '🎨 Desenhar com IA',
  moreIdeas: '🔁 Outras opções',
  changeText: '✏️ Mudar o texto',
  addText: '🔤 Colocar texto',
  newIdea: '✍️ Mudar a ideia',
  drawAgain: '🔁 Desenhar de novo',
  useDrawing: '✅ Usar essa imagem',
  redo: '🔁 Refazer com a mesma foto',
  fresh: '🆕 Nova figurinha',
  useNew: '🆕 Usar a nova',
  useNewSound: '🔊 Só o som dela',
  keepOld: '↩️ Continuar a anterior',
  paySite: '🌐 Continuar no site (grátis)',
  // preços vêm do painel (atualizam sem reiniciar)
  get payDay() { return `⚡ 1 dia sem limite · ${brl(PRICES.day)}` },
  get payWeek() { return `📅 7 dias sem limite · ${brl(PRICES.week)}` },
  get payMonth() { return `🗓️ 30 dias sem limite · ${brl(PRICES.month)}` },
  get payGroup() { return `👥 Para o grupo todo · ${brl(PRICES.group)}/mês` },
}
// pelo começo da opção (uma enquete antiga, com o preço de antes, também vale)
const PAY_PLAN = (a) => (/^⚡ 1 dia/.test(a) ? 'day' : /^📅 7 dias/.test(a) ? 'week' : /^🗓️ 30 dias/.test(a) ? 'month' : undefined)
const PAID_WORDS = /\b(paguei|pago|ja paguei|já paguei|fiz o pix|fiz pix|mandei o pix|transferi|comprovante|caiu|pagamento)\b/i
const PAY_WORDS = /^(pix|pagar|ilimitado|sem limite|liberar|assinar|quero mais|mais figurinhas?)$/

const sessions = new Map()
/** Título curto para as opções: sem nome do site, hashtags, "Ficheiro:", extensão; até ~34 letras. */
export function shortTitle(t, fallback) {
  let x = String(t || '').replace(/\s+/g, ' ').replace(/^(ficheiro|arquivo|file|imagem)\s*:\s*/i, '').replace(/#[\p{L}\p{N}_]+/gu, '')
  x = x.split(/\s+[|–—]\s+|\s+-\s+(?=wikip|youtube|tiktok|instagram|pinterest|facebook|globo|uol|g1)|\s+on TikTok\b|\s*:\s*(?=\S.{25,})/i)[0]
  x = x.replace(/\s+-\s+[\p{L}.]+(?:\s[\p{L}.]+)?$/u, '') // " - IMDb", " - Rede Globo"
  x = x.replace(/\.(svg|png|jpe?g|gif|webp|mp4)\b/gi, '').replace(/^tiktok$/i, '').replace(/\s+/g, ' ').trim()
  if (x.length > 34) x = x.slice(0, 34).replace(/\s+\S*$/, '') + '…'
  return x || fallback
}

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N} ]/gu, '').trim().toLowerCase()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Quem é a pessoa, de forma estável (o WhatsApp às vezes usa @lid no lugar do número). */
export function userKey(m) {
  const alt = m.key.remoteJidAlt || m.key.participantAlt
  const j = alt && alt.endsWith('@s.whatsapp.net') ? alt : m.key.remoteJid
  return jidNormalizedUser(j)
}

function unwrap(msg) {
  let c = msg || {}
  for (let i = 0; i < 4; i++) {
    const inner = c.ephemeralMessage?.message || c.viewOnceMessage?.message || c.viewOnceMessageV2?.message || c.viewOnceMessageV2Extension?.message || c.documentWithCaptionMessage?.message
    if (!inner) break
    c = inner
  }
  return c
}

function mediaOf(m) {
  const c = unwrap(m.message)
  // figurinha recebida: vira a base de uma figurinha nova (com texto e/ou som)
  if (c.stickerMessage) return { type: 'sticker', ext: 'webp', size: Number(c.stickerMessage.fileLength || 0), animated: !!c.stickerMessage.isAnimated }
  if (c.imageMessage) return { type: 'image', ext: 'jpg', size: Number(c.imageMessage.fileLength || 0) }
  if (c.videoMessage) return { type: c.videoMessage.gifPlayback ? 'gif' : 'video', ext: 'mp4', size: Number(c.videoMessage.fileLength || 0) }
  const d = c.documentMessage
  if (d?.mimetype?.startsWith('image/')) return { type: d.mimetype.includes('gif') ? 'gif' : 'image', ext: d.mimetype.split('/')[1].split(';')[0], size: Number(d.fileLength || 0) }
  if (d?.mimetype?.startsWith('video/')) return { type: 'video', ext: d.mimetype.split('/')[1].split(';')[0], size: Number(d.fileLength || 0) }
  return null
}

const MEDIA_KEYS = ['imageMessage', 'videoMessage', 'stickerMessage', 'documentMessage']

const FIG_WORD = /^\s*[!/#.]?\s*(?:fig|figu|figurinha|sticker)\b[\s:,-]*([\s\S]*)$/i
/** "fig" respondendo a uma mídia (serve para visualização única): devolve a mídia respondida como mensagem. */
export function quotedMediaMsg(m) {
  const c = unwrap(m.message)
  const ctx = c.extendedTextMessage?.contextInfo
  const hit = String(c.extendedTextMessage?.text || '').match(FIG_WORD)
  if (!ctx?.quotedMessage || !hit) return null
  const quoted = { key: { remoteJid: m.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant || undefined, fromMe: false }, message: ctx.quotedMessage, pushName: m.pushName }
  if (!mediaOf(quoted)) return null
  // o que veio depois do "fig" vale como legenda da mídia ("fig bom dia embaixo")
  const rest = hit[1].trim()
  if (rest) {
    const q = unwrap(quoted.message)
    const k = MEDIA_KEYS.find((x) => q[x])
    if (k && k !== 'stickerMessage') q[k] = { ...q[k], caption: rest }
  }
  return quoted
}

function audioOf(m) {
  const c = unwrap(m.message)
  if (c.audioMessage) {
    const a = c.audioMessage
    return { ext: a.ptt ? 'ogg' : (a.mimetype || 'audio/mp4').split('/')[1].split(';')[0], size: Number(a.fileLength || 0), seconds: Number(a.seconds || 0), ptt: !!a.ptt, forwarded: !!a.contextInfo?.isForwarded }
  }
  const d = c.documentMessage
  if (d?.mimetype?.startsWith('audio/')) return { ext: d.mimetype.split('/')[1].split(';')[0], size: Number(d.fileLength || 0) }
  return null
}

/** Vídeo (com som) mandado quando o robô pediu áudio: usa a trilha de áudio dele. */
function videoAudioOf(m) {
  const md = mediaOf(m)
  if (!md || md.type !== 'video') return null
  return { ext: md.ext, size: md.size, video: true }
}

const captionOf = (m) => {
  const c = unwrap(m.message)
  return String(c.imageMessage?.caption || c.videoMessage?.caption || c.documentMessage?.caption || '').trim()
}

const textOf = (m) => {
  const c = unwrap(m.message)
  return c.conversation || c.extendedTextMessage?.text || ''
}

/** Baixa a mídia contando os bytes de verdade (o tamanho informado na mensagem pode ser falso). */
async function download(sock, m) {
  const stream = await downloadMediaMessage(m, 'stream', {}, { reuploadRequest: sock.updateMediaMessage })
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

const BOOT = Date.now()

// fila: uma figurinha gerada por vez
let queue = Promise.resolve()
let waiting = 0

export function createFlow({ sendSticker, log = console, fetchMedia = download, ai = null, memeAi = null, agent = null, pix = null }) {
  // IA para quando a pessoa foge do roteiro: no máximo 15 respostas por pessoa por hora
  const aiUse = new Map()
  async function askAi(user, stage, text) {
    if (!ai || !text) return null
    const now = Date.now()
    const list = (aiUse.get(user) || []).filter((t) => now - t < 3600_000)
    if (list.length >= 30) return null
    list.push(now)
    aiUse.set(user, list)
    const reply = await ai(stage, text).catch(() => null)
    if (reply) log.log?.(`IA respondeu ${user} (${stage.slice(0, 40)})`)
    return reply
  }

  // áudio de voz → texto (até 20 por hora por pessoa)
  const hearUse = new Map()
  const SPOKEN_N = { um: 1, uma: 1, primeiro: 1, primeira: 1, dois: 2, duas: 2, segundo: 2, segunda: 2, tres: 3, terceiro: 3, terceira: 3, quatro: 4, quarto: 4, quarta: 4, cinco: 5, quinto: 5, quinta: 5 }
  async function hear(sock, m, user, jid, au) {
    if (!memeAi?.hear) return null
    const now = Date.now()
    const list = (hearUse.get(user) || []).filter((t) => now - t < 3600_000)
    if (list.length >= 20) {
      await say(sock, jid, '🎤 Muitos áudios seguidos. Pode escrever o que quer? ✍️', m)
      return null
    }
    list.push(now)
    hearUse.set(user, list)
    await sock.readMessages([m.key]).catch(() => {})
    await sock.sendPresenceUpdate('composing', jid).catch(() => {})
    let text = ''
    try {
      const mp3 = await toSpeechMp3(await fetchMedia(sock, m), au.ext, 60)
      text = await memeAi.hear(mp3, Math.min(60, au.seconds || 30))
    } catch (e) {
      log.error?.('áudio de voz', e?.message)
      await say(sock, jid, '😕 Não consegui ouvir esse áudio agora. Pode escrever? ✍️', m)
      return null
    }
    // frase falada vem com ponto final e aspas: atrapalham o texto da figurinha
    text = String(text || '').replace(/^[\s"“”']+|[\s"“”']+$/g, '').replace(/(?<![.])\.$/, '').trim()
    if (!text) {
      await say(sock, jid, '😕 Não entendi o áudio. Pode falar de novo ou escrever? ✍️', m)
      return null
    }
    log.log?.(`áudio de voz de ${user} (${au.seconds || '?'} s): "${text.slice(0, 80)}"`)
    await say(sock, jid, `🎤 _${text.slice(0, 200)}_`, m)
    // "a segunda", "três": vira o número da opção
    const n = SPOKEN_N[norm(text).replace(/^(a|o|opcao|numero|na|no)\s+/, '')]
    return n ? String(n) : text
  }

  async function say(sock, jid, text, quoted) {
    await sock.sendPresenceUpdate('composing', jid).catch(() => {})
    await sleep(400 + Math.random() * 600)
    await sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined)
  }

  async function ask(sock, s, question, options, hint = '') {
    s.options = options
    s.question = question
    s.pollId = await sendPoll(sock, s.jid, hint ? `${question}\n${hint}` : question, options)
  }
  /** Manda de novo a enquete atual (embaixo de tudo), em vez de pedir "responda a pergunta de cima". */
  async function reask(sock, s, note = '') {
    if (!s?.options || !s.question || !POLL_STAGES.includes(s.stage)) return note ? say(sock, s.jid, note) : undefined
    if (note) await say(sock, s.jid, note)
    await ask(sock, s, s.question, s.options)
  }
  // etapas: com foto são 3 (fundo, texto, som); com vídeo, GIF ou figurinha, 2
  const stepsOf = (s) => s.steps || (s.hasBg ? ['bg', 'text', 'sound'] : ['text', 'sound'])
  const stepTitle = (s, key, name) => {
    const list = stepsOf(s)
    return list.length > 1 ? `${list.indexOf(key) + 1}/${list.length} · ${name}` : name
  }
  const BACK_HINT = '\n\n_↩️ *voltar*: etapa anterior_'

  function touch(s) {
    clearTimeout(s.timer)
    s.timer = setTimeout(() => sessions.delete(s.user), SESSION_MS)
  }

  function end(s) {
    clearTimeout(s.timer)
    sessions.delete(s.user)
  }

  /** Interpreta a resposta: voto na enquete, número da opção ou o texto da opção. */
  function answerFrom(s, m, vote) {
    if (vote) return vote.pollId === s.pollId ? vote.option : null
    const t = norm(textOf(m))
    if (!t || !s.options) return null
    const n = Number(t)
    if (Number.isInteger(n) && n >= 1 && n <= s.options.length) return s.options[n - 1]
    // na etapa do texto, o que a pessoa digita é o texto da figurinha: só vale a opção escrita inteira
    if (['text-choice', 'text-where'].includes(s.stage)) return s.options.find((o) => norm(o) === t || (t.length >= 5 && norm(o).endsWith(t))) ?? null
    return s.options.find((o) => norm(o) === t || norm(o).includes(t)) ?? null
  }

  async function searchSounds(q) {
    const r = await fetch(`${SITE}/api/sounds/myinstants?q=${encodeURIComponent(q)}`)
    if (!r.ok) throw new Error('busca de som falhou')
    return (await r.json()).items || []
  }

  async function loadSound(item) {
    if (!item.url && item.page) {
      const { data, ext } = await tiktokDownload(item.page, 'audio')
      return toStickerAudio(data, ext, STICKER_AUDIO_MAX)
    }
    const r = await fetch(SITE + item.url)
    if (!r.ok) throw new Error('não baixou o som')
    return toStickerAudio(Buffer.from(await r.arrayBuffer()), 'mp3', STICKER_AUDIO_MAX)
  }

  /** Busca completa; se não achar, tenta só as primeiras palavras ("faustão errou feio" → "faustão errou"). */
  async function findSounds(q) {
    // TikTok primeiro (o som dos vídeos), intercalado com os botões do MyInstants
    const tt = memeAi?.tiktok ? (await memeAi.tiktok(q).catch(() => [])).filter((it) => it.audio || it.page).map((it) => ({ title: it.title, url: it.audio, page: it.page })) : []
    let found = await searchSounds(q).catch(() => [])
    for (const n of [3, 2, 1]) {
      if (found.length) break
      const shorter = q.split(/\s+/).slice(0, n).join(' ')
      if (shorter !== q) found = await searchSounds(shorter).catch(() => [])
    }
    // "hino do internacional": som de outro time não serve; com palavra que distingue, só entra quem a tiver no título
    const GENERIC = /^(hino|som|sons|audio|musica|barulho|voz|toque|meme|do|da|de|dos|das|o|a|os|as|e|com|um|uma|oficial|versao|completo)$/
    const keys = norm(q).split(/\s+/).filter((w) => w.length >= 3 && !GENERIC.test(w))
    if (keys.length) {
      const hit = (it) => keys.some((k) => norm(it.title).includes(k))
      const good = found.filter(hit)
      found = good.length ? good : (await searchSounds(keys.join(' ')).catch(() => [])).filter(hit)
    }
    const mixed = []
    for (let i = 0; i < Math.max(tt.length, found.length); i++) {
      if (tt[i]) mixed.push(tt[i])
      if (found[i]) mixed.push(found[i])
    }
    return mixed.slice(0, 30)
  }

  const SOUND_ASK = `🔊 *Digite o nome do som*\n_Ex.: faustão errou, bruh, tome, uepa, vine boom_`

  /** Busca o que a pessoa digitou e já toca o primeiro resultado. */
  async function soundResults(sock, s, q) {
    s.query = q.slice(0, 60)
    s.found = await findSounds(s.query)
    s.foundIdx = 0
    return playFound(sock, s)
  }

  /** Manda 3 sons da busca (prévias numeradas) e pergunta qual usar; "Mais 3 sons" mostra os próximos. */
  async function playFound(sock, s) {
    // pedido completo pela conversa ("gera com o som do faustão"): usa o primeiro que carregar
    if (s.pending?.generate) {
      while (s.found?.length && s.foundIdx < s.found.length) {
        const item = s.found[s.foundIdx++]
        try {
          return await previewAndConfirm(sock, s, await loadSound(item), item.title, 'meme')
        } catch { /* próximo */ }
      }
    }
    const page = []
    // carrega em paralelo (o TikTok leva uns segundos cada); os que falharem são pulados
    while (page.length < 3 && s.found?.length && s.foundIdx < s.found.length) {
      const batch = s.found.slice(s.foundIdx, s.foundIdx + 3 - page.length)
      s.foundIdx += batch.length
      const got = await Promise.all(batch.map((item) => loadSound(item).then((ogg) => ({ item, ogg })).catch(() => null)))
      page.push(...got.filter(Boolean))
    }
    if (!page.length) {
      s.stage = 'search-input'
      return say(sock, s.jid, s.foundIdx ? `🔎 Acabaram os sons de "${s.query}".\n${SOUND_ASK}${BACK_HINT}` : `🔎 Não achei som com esse nome.\n${SOUND_ASK}${BACK_HINT}`)
    }
    s.soundPage = page
    return sendSoundPage(sock, s)
  }

  async function sendSoundPage(sock, s) {
    const page = s.soundPage
    const nums = ['1️⃣', '2️⃣', '3️⃣']
    for (let i = 0; i < page.length; i++) {
      await say(sock, s.jid, `${nums[i]} ${shortTitle(page[i].item.title, 'Som ' + (i + 1))}`)
      await sock.sendMessage(s.jid, { audio: await uniqueOgg(page[i].ogg).catch(() => page[i].ogg), mimetype: 'audio/ogg; codecs=opus', ptt: true })
    }
    s.stage = 'sound-pick'
    const opts = page.map((p, i) => `${i + 1}. ${shortTitle(p.item.title, 'Som ' + (i + 1))}`)
    if (s.foundIdx < s.found.length) opts.push(OPT.moreSounds)
    opts.push(OPT.resend, OPT.typeSound, OPT.back)
    await ask(sock, s, '👆 Qual som?', opts, '')
  }

  async function previewAndConfirm(sock, s, ogg, title, kind) {
    s.audio = ogg
    s.soundKind = kind
    s.previewTitle = title
    log.log?.(`prévia de som (${kind}, ${ogg.length} bytes)`)
    await sock.sendMessage(s.jid, { audio: await uniqueOgg(ogg).catch(() => ogg), mimetype: 'audio/ogg; codecs=opus', ptt: true })
    if (s.pending?.generate) {
      delete s.pending.generate
      return generate(sock, s)
    }
    s.stage = 'sound-confirm'
    const q = kind === 'mine' ? '👆 Usar esse som?' : `👆 "${title.slice(0, 40)}": usar esse som?`
    const opts = kind === 'mine' ? [OPT.ok, OPT.resend, OPT.otherAudio, OPT.back] : [OPT.ok, OPT.resend, OPT.nextSound, OPT.typeSound, OPT.back]
    await ask(sock, s, q, opts, '')
  }

  const lastMedia = new Map() // pessoa → foto/vídeo da última figurinha (para refazer)

  /* ---------- limite do dia e Pix ---------- */
  const payments = new Map() // pessoa → cobrança Pix aberta { id, jid, plan, expiresAt, timer, resume }
  const brDate = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às')

  /** Acabou o limite: continuar no site (grátis) ou Pix para ficar sem limite. */
  async function limitReached(sock, user, jid, quoted, resumeMedia) {
    if (!pix) return say(sock, jid, `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}/criar`, quoted)
    // já tem um Pix aberto: lembra em vez de oferecer de novo
    const open = payments.get(user)
    if (open) {
      if (resumeMedia) open.resume = resumeMedia
      return say(sock, open.jid, '💠 Seu Pix ainda está aberto 👆 Pague com o código acima.\n✅ Quando cair, eu aviso e já faço a figurinha.')
    }
    const old = sessions.get(user)
    if (old) end(old)
    const s = { user, jid, stage: 'pay-choice', resumeMedia }
    sessions.set(user, s)
    touch(s)
    await ask(sock, s, `🚫 Acabaram suas ${DAILY_LIMIT} grátis de hoje`, [OPT.paySite, OPT.payDay, OPT.payWeek, OPT.payMonth])
  }

  /** Oferece os planos mesmo sem ter chegado no limite ("pix", "ilimitado"). */
  async function offerPix(sock, user, jid) {
    if (!pix) return say(sock, jid, `No site é grátis e sem limite: ${SITE}/criar`)
    const until = paidUntil(user)
    if (until) return say(sock, jid, `✅ Você está *sem limite* até *${brDate(until)}*. Pagando de novo, o tempo soma.`).then(() => offerPlans(sock, user, jid))
    return offerPlans(sock, user, jid)
  }
  async function offerPlans(sock, user, jid) {
    const old = sessions.get(user)
    if (old) end(old)
    const s = { user, jid, stage: 'pay-choice' }
    sessions.set(user, s)
    touch(s)
    await ask(sock, s, '⚡ Figurinhas sem limite', [OPT.payDay, OPT.payWeek, OPT.payMonth, OPT.payGroup, OPT.paySite])
  }

  /** Gera o Pix (QR + código copia e cola) e fica conferindo até pagar. */
  async function startPix(sock, user, jid, plan, resume) {
    let rec
    try {
      rec = await pix.create(user, plan)
    } catch (e) {
      log.error?.('pix', e?.message)
      return say(sock, jid, `⚠️ Não consegui gerar o Pix agora. Tente daqui a pouco.\nOu use o site grátis: ${SITE}/criar`)
    }
    const price = `R$ ${Number(rec.amount).toFixed(2).replace('.', ',')}`
    const caption = `💠 *Pix de ${price}* · ${rec.label}\n\n` +
      '1️⃣ Copie o código abaixo (toque e segure → *Copiar*)\n' +
      '2️⃣ No banco: *Pix Copia e Cola* → cole e pague\n\n' +
      '✅ Quando cair, eu aviso aqui. Vale 30 min.'
    if (rec.qrBase64) await sock.sendMessage(jid, { image: Buffer.from(rec.qrBase64, 'base64'), caption }).catch(() => say(sock, jid, caption))
    else await say(sock, jid, caption)
    await sock.sendMessage(jid, { text: rec.qr })
    watchPayment(sock, user, jid, rec, resume)
  }

  function watchPayment(sock, user, jid, rec, resume) {
    const prev = payments.get(user)
    if (prev) clearInterval(prev.timer)
    const pay = { id: rec.id, jid, plan: rec.plan, expiresAt: rec.expiresAt, resume, checking: false }
    pay.timer = setInterval(() => pollPayment(sock, user, pay).catch(() => {}), 5000)
    pay.timer.unref?.()
    payments.set(user, pay)
  }

  /** Confere no site (que confere no Mercado Pago). Só libera com pagamento aprovado de verdade. */
  async function pollPayment(sock, user, pay) {
    if (pay.checking || payments.get(user) !== pay) return null
    pay.checking = true
    try {
      const st = await pix.status(pay.id)
      if (st?.status === 'approved' && st.until) {
        clearInterval(pay.timer)
        payments.delete(user)
        setPaid({ [String(st.user || user).split('@')[0]]: st.until })
        log.log?.(`pix aprovado ${pay.id} (${pay.plan})`)
        await say(sock, pay.jid, `✅ *Pago!* Obrigado 💚\nVocê está *sem limite* até *${brDate(st.until)}* 🎉${pay.resume ? '' : '\n\n📷 Mande foto, vídeo ou GIF.'}`)
        if (pay.resume) return startWithMedia(sock, pay.resume.m, user, pay.jid, pay.resume.media)
        return st
      }
      if (['rejected', 'cancelled', 'expired'].includes(st?.status) || Date.now() > pay.expiresAt + 10 * 60_000) {
        clearInterval(pay.timer)
        payments.delete(user)
        await say(sock, pay.jid, '⏰ O Pix venceu. Para gerar outro, mande *pix*.')
      }
      return st
    } finally {
      pay.checking = false
    }
  }

  /** "Paguei" ou comprovante: confere na hora; nunca libera sem a confirmação do banco. */
  async function checkPaidNow(sock, user, jid, proof = false) {
    const pay = payments.get(user)
    if (!pay) {
      if (paidUntil(user)) return say(sock, jid, `✅ Você já está sem limite até *${brDate(paidUntil(user))}*. Mande uma foto ou vídeo!`)
      return say(sock, jid, '🤔 Não achei Pix aberto seu. Para ficar sem limite, mande *pix*.')
    }
    const now = Date.now()
    if (now - (pay.lastAsk || 0) < 8000) return
    pay.lastAsk = now
    const st = await pollPayment(sock, user, pay).catch(() => null)
    if (st?.status === 'approved') return
    return say(sock, jid,
      (proof ? '📄 Eu confiro direto com o banco, o comprovante não precisa.\n' : '') +
      '🔎 O Pix ainda não caiu. Assim que cair, eu aviso aqui.\nAinda não pagou? Use o código acima 👆')
  }

  /** Faz e manda a figurinha descrita em spec; devolve o número dela. */
  async function produce(sock, jid, user, spec) {
    const st = spec.useSticker
      ? { webp: spec.sticker, kind: spec.animated ? 'animated' : 'static' }
      : await makeSticker({ data: spec.data, kind: spec.type, ext: spec.ext, text: spec.text, textPosition: spec.textPosition })
    const num = await sendSticker(sock, jid, { webp: st.webp, kind: st.kind, ogg: spec.audio || null, alt: user }, undefined)
    log.log?.(`conversa: figurinha enviada (${st.kind}${spec.audio ? `, com som ${spec.audio.length} bytes` : ', sem som'})`)
    consume(user)
    track(user, 'made')
    const left = remaining(user)
    const numbered = typeof num === 'number'
    await say(sock, jid,
      `✅ *Pronto!*${numbered ? ` *#${num}*` : ''}\n` +
      `⭐ Guardar: toque e segure → *Favoritar*${spec.audio ? '\n🔊 Ouvir: toque nela' : ''}` +
      (numbered ? `\n🔁 Sumiu ou sem som? Mande *#${num}*` : '') + '\n\n' +
      (left === Infinity ? '📷 Outra? É só mandar.' : left > 0 ? `📷 Outra? É só mandar (faltam ${left} hoje).` : `🎁 Acabaram as ${DAILY_LIMIT} grátis de hoje.${pix ? `\n⚡ Mais agora: mande *pix* (${brl(PRICES.day)}) ou use o site: ` + SITE : '\nNo site é à vontade: ' + SITE}`) +
      '\n\n_feito por Augusto Luiz_')
    return num
  }

  async function generate(sock, s) {
    s.stage = 'generating'
    const jid = s.jid
    waiting++
    if (waiting > 1) await say(sock, jid, `⏳ ${waiting - 1} na sua frente, já já sai a sua.`)
    else await say(sock, jid, '⏳ Fazendo sua figurinha…')
    const useSticker = !!(s.media.sticker && !s.text)
    const spec = { type: s.media.type, ext: s.media.ext, animated: !!s.media.animated, useSticker, text: s.text || null, textPosition: s.textPosition || null }
    // guardada no disco: se o robô cair ou atualizar no meio, termina ao voltar
    const jobId = saveJob({ where: 'pv', jid, user: s.user, ...spec }, { data: useSticker ? null : s.media.data, sticker: useSticker ? s.media.sticker : null, audio: s.audio || null })
    const job = queue.then(async () => {
      try {
        await produce(sock, jid, s.user, { ...spec, data: s.media.data, sticker: s.media.sticker, audio: s.audio || null })
      } catch (e) {
        log.error?.('falha ao gerar', e?.message)
        await say(sock, jid, '⚠️ Não consegui fazer essa figurinha. Tente com outra foto ou um vídeo mais curto.')
      } finally {
        doneJob(jobId)
        waiting--
        end(s)
      }
    })
    queue = job.catch(() => {})
    return job
  }

  /** Figurinhas que ficaram pela metade quando o robô caiu ou foi atualizado. */
  function resumeJobs(sock, jobs) {
    for (const j of jobs) {
      const job = queue.then(async () => {
        const why = reasonText()
        try {
          if (!j.fresh) throw new Error('antiga demais')
          await say(sock, j.jid, `🔄 Voltei! ${why[0].toUpperCase() + why.slice(1)} enquanto fazia sua figurinha. Aqui está ela 👇`)
          await produce(sock, j.jid, j.user, { ...j, data: j.data.data, sticker: j.data.sticker, audio: j.data.audio || null })
          log.log?.(`conversa: figurinha retomada depois de reiniciar (${j.jid})`)
        } catch (e) {
          log.error?.('retomar figurinha:', e?.message)
          await say(sock, j.jid, `⚠️ Desculpa! ${why[0].toUpperCase() + why.slice(1)} enquanto fazia sua figurinha e não consegui terminar.\nMande a foto ou vídeo de novo, por favor 🙏`)
        } finally {
          doneJob(j.id)
        }
      })
      queue = job.catch(() => {})
    }
  }

  async function startWithMedia(sock, m, user, jid, media) {
    if (remaining(user) <= 0) return limitReached(sock, user, jid, m, { m, media })
    if (media.size > MAX_MEDIA) {
      await say(sock, jid, '📦 Arquivo grande demais. Mande foto ou vídeo de até 25 MB.', m)
      return
    }
    const old = sessions.get(user)
    if (old) end(old)
    const s = { user, jid, stage: 'downloading' }
    sessions.set(user, s)
    touch(s)
    await sock.readMessages([m.key]).catch(() => {})
    try {
      s.media = { ...media, data: await fetchMedia(sock, m) }
    } catch {
      end(s)
      await say(sock, jid, '⚠️ Não consegui baixar esse arquivo. Pode mandar de novo?', m)
      return
    }
    // imagem gigante (resolução absurda) derruba a máquina pequena: recusa antes de processar
    if (s.media.type === 'image') {
      const meta = await sharp(s.media.data, { limitInputPixels: false }).metadata().catch(() => null)
      if (!meta || (meta.width || 0) * (meta.height || 0) > 40_000_000) {
        end(s)
        await say(sock, jid, '📦 Essa imagem é grande demais. Mande uma foto normal da galeria.', m)
        return
      }
    }
    if (s.media.type === 'sticker') {
      // a figurinha já vem recortada: guarda o original e prepara uma versão editável
      const original = s.media.data
      try {
        s.media = s.media.animated
          ? { type: 'gif', ext: 'gif', data: await sharp(original, { animated: true, limitInputPixels: 40_000_000 }).gif().toBuffer(), sticker: original, animated: true }
          : { type: 'image', ext: 'png', data: await sharp(original, { limitInputPixels: 40_000_000 }).png().toBuffer(), sticker: original, animated: false }
      } catch {
        end(s)
        await say(sock, jid, '⚠️ Não consegui abrir essa figurinha. Tente outra, ou mande foto ou vídeo.', m)
        return
      }
      s.hasBg = false
      s.origMedia = s.media
      return askText(sock, s, 'Vamos transformar essa figurinha!\n')
    }
    s.hasBg = s.media.type === 'image' && cutoutAvailable()
    s.origMedia = s.media
    // legenda junto da foto/vídeo ("bom dia embaixo, sem fundo, som do faustão"): a IA separa o que fazer
    const cap = captionOf(m).slice(0, 300)
    if (cap && agent) {
      const what = s.media.type === 'image' ? 'foto' : s.media.type === 'gif' ? 'GIF' : 'vídeo'
      const res = await agent(`etapa: acabou de mandar ${what} com legenda (a legenda diz como quer a figurinha dessa ${what}); imagem: ${s.media.type}; texto: nenhum; som: nenhum`, cap).catch(() => null)
      for (const a of res?.actions || []) addPending(s, a)
      if (s.pending?.text && !s.pending.bg && s.hasBg) s.pending.bg = 'keep'
      if (s.pending && Object.keys(s.pending).length) log.log?.(`legenda de ${user}: ${Object.keys(s.pending).join(', ')}`)
    }
    return begin(sock, s)
  }

  /** Primeira etapa: fundo (foto) ou texto (vídeo, GIF). */
  async function begin(sock, s) {
    s.text = null
    s.audio = null
    // foto, vídeo ou GIF: primeiro pergunta se quer gerar na hora (como está) ou editar
    const p = s.pending || {}
    if (!s.noQuick && !p.text && !p.sound && !p.bg && !p.noSound && !p.videoSound) return askQuick(sock, s)
    if (s.hasBg) return askBg(sock, s)
    return askText(sock, s)
  }

  async function askQuick(sock, s) {
    s.stage = 'quick'
    s.quick = true
    s.text = null
    s.audio = null
    s.media = s.origMedia || s.media
    const sound = s.media?.type === 'video' && (await videoSound(s))
    const what = s.media?.type === 'image' ? 'Foto recebida' : s.media?.type === 'gif' ? 'GIF recebido' : sound ? 'Vídeo com som recebido' : 'Vídeo recebido'
    const useAsIs = sound ? OPT.useAsIs : '⚡ Gerar agora (do jeito que está)'
    const edit = s.hasBg ? '✏️ Editar (fundo, texto e som)' : OPT.edit
    s.quickUse = useAsIs
    await ask(sock, s, `${s.media?.type === 'image' ? '📷' : '🎬'} ${what}! Como quer?`, [useAsIs, edit])
  }
  const editFirst = (sock, s) => (s.hasBg ? askBg(sock, s) : askText(sock, s))

  async function askBg(sock, s) {
    s.media = s.origMedia
    s.stage = 'bg-choice'
    // já disse o que quer ("tira o fundo"): segue sem mostrar a enquete
    const q = stepTitle(s, 'bg', 'Tirar o fundo?')
    if (s.pending?.bg) {
      s.options = [OPT.cutBg, OPT.keepBg]
      s.question = q
      return resume(sock, s)
    }
    await ask(sock, s, q, s.quick ? [OPT.cutBg, OPT.keepBg, OPT.back] : [OPT.cutBg, OPT.keepBg])
  }

  async function askText(sock, s, prefix = '') {
    if (s.pending?.text) {
      applyText(s, s.pending.text)
      delete s.pending.text
      return askSound(sock, s)
    }
    s.stage = 'text-choice'
    s.text = null
    s.textPosition = 'bottom'
    const opts = [OPT.textYes, OPT.noText]
    if (canGoBack(s)) opts.push(OPT.back)
    await ask(sock, s, prefix + stepTitle(s, 'text', 'Colocar texto?'), opts)
  }
  // dá para voltar da etapa do texto: para o fundo (foto), para a escolha do meme ou para os resultados da busca
  const canGoBack = (s) => !!(s.hasBg || s.aiOptions || s.findItems || s.quick)
  function backFromText(sock, s) {
    if (s.aiOptions) return askMemeOptions(sock, s)
    if (s.hasBg) return askBg(sock, s)
    if (s.quick) return askQuick(sock, s)
    if (s.findItems) return askFindPick(sock, s)
    return askText(sock, s)
  }

  /** Onde vai o texto (e a sugestão da IA, no meme). */
  async function askTextWhere(sock, s) {
    s.stage = 'text-where'
    s.textPosition = 'bottom'
    const opts = []
    if (s.suggest) opts.push(`💡 ${[s.suggest.top, s.suggest.bottom].filter(Boolean).join(' / ')}`.slice(0, 95))
    opts.push(OPT.textBottom, OPT.textTop, OPT.textBoth, OPT.back)
    await ask(sock, s, s.suggest ? 'Qual texto? (💡 sugestão)' : 'Onde vai o texto?', opts)
  }

  /** Som do próprio vídeo que a pessoa mandou (primeiros segundos, iguais aos da figurinha). */
  async function videoSound(s) {
    if (s.videoAudio === undefined) {
      s.videoAudio = null
      if (s.media?.type === 'video') s.videoAudio = await toStickerAudio(s.media.data, s.media.ext, STICKER_AUDIO_MAX).catch(() => null)
    }
    return s.videoAudio
  }

  async function askSound(sock, s) {
    const p = s.pending || {}
    if (p.noSound) {
      delete p.noSound
      s.audio = null
      return generate(sock, s)
    }
    if (p.videoSound) {
      delete p.videoSound
      if (await videoSound(s)) return previewAndConfirm(sock, s, s.videoAudio, 'som do vídeo', 'mine')
    }
    if (p.sound) {
      const q = p.sound
      delete p.sound
      return soundResults(sock, s, q)
    }
    if (s.audio) return previewAndConfirm(sock, s, s.audio, 'som do vídeo', 'mine')
    s.stage = 'sound-choice'
    const opts = [OPT.memeSound, OPT.myAudio, OPT.noSound, OPT.back]
    if (await videoSound(s)) opts.unshift(OPT.videoSound)
    await ask(sock, s, stepTitle(s, 'sound', 'Som da figurinha'), opts)
  }

  /* ---------- conversa com IA: o que a pessoa escreve vira ações ---------- */
  const describe = (s, user = s?.user) => {
    if (!s || s.stage === 'after' || (!s.media && ['start-menu', 'meme-idea', 'draw-idea'].includes(s.stage))) return `sem conversa (ainda não mandou imagem); figurinhas que ainda pode fazer hoje: ${remaining(user) === Infinity ? 'sem limite' : remaining(user)}`
    const media = s.media ? (s.media.type === 'video' ? `vídeo${s.videoAudio ? ' com som' : ''}` : s.media.type) : 'nenhuma'
    const opts = s.options && POLL_STAGES.includes(s.stage) ? `; opções: ${s.options.map((o, i) => `${i + 1}) ${o}`).join(' ')}` : ''
    return `etapa: ${(s.question || s.stage).replace(/\n/g, ' ')}${opts}; imagem: ${media}; texto: ${s.text ? s.text.replace(/\n/g, ' / ') : 'nenhum'}; som: ${s.audio ? 'escolhido' : 'nenhum'}`
  }
  const busy = (s) => s && ['generating', 'cutting', 'downloading'].includes(s.stage)

  /** Aplica um texto pedido na conversa. */
  function applyText(s, t) {
    const top = (t.top || '').trim()
    const bottom = (t.bottom || '').trim()
    s.text = top && bottom ? `${top}\n${bottom}` : top || bottom || null
    s.textPosition = top && bottom ? 'both' : top ? 'top' : 'bottom'
  }

  /** Executa as ações da IA; o que ainda não dá para fazer fica guardado (pending) para a etapa certa. */
  async function runAgent(sock, m, user, jid, text) {
    let s = sessions.get(user)
    if (s && s.stage === 'after') {
      end(s)
      s = null
    }
    if (busy(s)) return say(sock, jid, '⏳ Espera eu terminar a figurinha anterior.')
    // memória curta: as últimas mensagens da pessoa (10 min), para entender "ele", "isso", "essa"
    const hist = (recent.get(user) || []).filter((h) => Date.now() - h.at < 600_000)
    const ctx = describe(s, user) + (hist.length ? `; mensagens anteriores da pessoa: ${hist.map((h) => `"${h.t}"`).join(' | ')}` : '')
    recent.set(user, [...hist, { t: text.slice(0, 120), at: Date.now() }].slice(-3))
    const res = agent ? await agent(ctx, text).catch(() => null) : null
    if (!res) {
      const r = await askAi(user, describe(s, user), text)
      return say(sock, jid, r || (s ? '👆 Toque em uma opção da enquete acima (ou mande *cancelar*).' : welcome()))
    }
    // "gerar" só quando a pessoa pediu com essas palavras (a IA às vezes acrescenta sozinha)
    const wantsGo = /\b(manda|mande|envia|envie|gera|gerar|gere|finaliza|pronto|pode ser|pode mandar|ta bom|tá bom|ficou bom|faz|faça|cria)\b/i.test(text)
    // pergunta ("qual pergunta?", "como faço?") nunca começa figurinha nova: só responde e repete a enquete
    const question = /\?|^\s*(qual|quais|como|onde|cad[eê]|o que|oq|oque|porque|por que|pq|quando|quem|n[aã]o entendi|entendi n[aã]o|hein|ue|uai)\b/i.test(text)
    const actions = (res.actions || []).filter((a) => a.type !== 'generate' || wantsGo).filter((a) => !question || !['meme', 'draw', 'find', 'menu'].includes(a.type))
    const real = actions.filter((a) => a.type !== 'answer' && !(a.type === 'cancel' && !s))
    // já viu o menu e continua descrevendo o que quer: em vez de mandar o menu de novo, faz o meme com o que escreveu
    const sawMenu = s && !s.media && ['start-menu', 'meme-idea'].includes(s.stage)
    if (sawMenu && !question && !real.some((a) => ['meme', 'draw', 'find', 'cancel'].includes(a.type)) && norm(text).split(/\s+/).length >= 2) {
      if (remaining(user) <= 0) return limitReached(sock, user, jid)
      end(s)
      s = { user, jid, stage: 'starting', pending: {} }
      sessions.set(user, s)
      touch(s)
      for (const a of real) addPending(s, a)
      const wasMemeIdea = s.stage === 'meme-idea'
      return wasMemeIdea || /\bmemes?\b/i.test(text) || norm(text).split(/\s+/).length > 5 ? memeFromIdea(sock, s, text) : startFind(sock, s, text)
    }
    // pedido vago ("criar do zero"): enquete com as formas de criar
    if (real.some((a) => a.type === 'menu') && !real.some((a) => ['meme', 'draw', 'find'].includes(a.type)) && !s) {
      if (s) end(s)
      if (res.reply && !/^bora/i.test(res.reply.trim())) await say(sock, jid, res.reply)
      return startMenu(sock, user, jid)
    }
    if (res.reply && !/^bora!? escolha como/i.test(res.reply.trim())) await say(sock, jid, res.reply)
    // nada para fazer: repete a pergunta atual (a pessoa não precisa rolar a conversa para achar)
    if (!real.length) return s ? reask(sock, s) : undefined
    // começa algo novo (meme ou desenho): sessão nova com o resto como pendência
    const first = real.findIndex((a) => ['meme', 'draw', 'find'].includes(a.type))
    if (first >= 0) {
      if (remaining(user) <= 0) return limitReached(sock, user, jid)
      if (s) end(s)
      s = { user, jid, stage: 'starting', pending: {} }
      sessions.set(user, s)
      touch(s)
      real.forEach((x, i) => i !== first && addPending(s, x))
      const a = real[first]
      // pediu som e a IA deixou escapar ("com áudio do hino do inter"): pega do próprio texto
      const soundSaid = text.match(/\b(?:som|sons|[áa]udio|m[úu]sica|hino|barulho|voz|toque)\s+(?:d[aoe]s?\s+)?(.{3,60}?)\s*(?:[,.!]|$|\s+e\s+(?:com|sem|o|a)\b)/i)
      if (a.type === 'find' && !s.pending.sound && !s.pending.noSound && soundSaid) {
        const w = soundSaid[0].split(/\s+/)[0].toLowerCase()
        s.pending.sound = (w === 'hino' ? 'hino ' : '') + soundSaid[1].replace(/^(d[aoe]s?)\s+/i, '')
      }
      // pedido completo (texto, som ou sem fundo junto): busca, mostra 3 prontas; escolheu, sai a figurinha
      const textA = real.find((x) => x.type === 'text' && ((x.top || '').trim() || (x.bottom || '').trim()))
      if (a.type === 'find' && (textA || s.pending.sound || s.pending.bg === 'cut' || s.pending.noSound)) {
        delete s.pending.text
        return startCompose(sock, s, a, textA, text)
      }
      // a IA já montou a busca (tipo, português e inglês): vai direto
      if (a.type === 'find') return startFind(sock, s, a.query || text, a.kind, a.en)
      // sem desenho por IA: pedido de imagem nova vira busca; meme por IA só quando falou "meme" ou contou uma situação
      const askedMeme = /\bmemes?\b/i.test(text) || norm(text).split(/\s+/).length > 5
      if (a.type === 'draw' || !askedMeme) return startFind(sock, s, text)
      return memeFromIdea(sock, s, a.idea || text)
    }
    if (!s) return
    touch(s)
    s.pending ||= {}
    for (const a of real) addPending(s, a)
    if (real.some((a) => a.type === 'cancel')) {
      end(s)
      return say(sock, jid, '✔️ Cancelado. Mande uma foto ou vídeo quando quiser.')
    }
    return resume(sock, s)
  }

  async function startMenu(sock, user, jid, title) {
    const s = { user, jid, stage: 'start-menu', pending: {} }
    sessions.set(user, s)
    touch(s)
    await ask(sock, s, title || 'Como quer criar?', [OPT.useMine, OPT.findMedia, OPT.aiMeme])
  }

  function addPending(s, a) {
    s.pending ||= {}
    if (a.type === 'text' && ((a.top || '').trim() || (a.bottom || '').trim())) s.pending.text = a
    if (a.type === 'sound') s.pending.sound = a.query
    if (a.type === 'video_sound') s.pending.videoSound = true
    if (a.type === 'no_sound') s.pending.noSound = true
    if (a.type === 'generate') s.pending.generate = true
    if (a.type === 'pick') s.pending.pick = a.n
    if (a.type === 'cutout') s.pending.bg = 'cut'
    if (a.type === 'keep_bg') s.pending.bg = 'keep'
    if (a.type === 'back') s.pending.back = true
  }

  // resposta "como se tivesse tocado" na enquete atual
  const fake = (s, text) => ({ key: { remoteJid: s.jid, id: `ia-${Date.now()}-${Math.random()}` }, message: { conversation: String(text) } })

  /** Continua de onde a pessoa está, usando o que ficou pendente. */
  async function resume(sock, s) {
    const p = s.pending || {}
    // escolhas faladas: "a segunda", "tira o fundo", "volta"
    if (p.pick && s.options && POLL_STAGES.includes(s.stage)) {
      const n = Math.min(p.pick, s.options.length)
      delete p.pick
      return safeStep(sock, s, fake(s, n), null)
    }
    if (p.bg && s.stage === 'bg-choice' && s.options) {
      const n = s.options.indexOf(p.bg === 'cut' ? OPT.cutBg : OPT.keepBg) + 1
      delete p.bg
      if (n > 0) return safeStep(sock, s, fake(s, n), null)
    }
    if (p.back) {
      delete p.back
      const n = s.options ? s.options.indexOf(OPT.back) + 1 : 0
      if (n > 0 && POLL_STAGES.includes(s.stage)) return safeStep(sock, s, fake(s, n), null)
      if (['text-input', 'audio-input', 'search-input', 'meme-idea', 'draw-idea', 'find-input'].includes(s.stage)) return safeStep(sock, s, fake(s, 'voltar'), null)
      if (s.aiOptions) return askMemeOptions(sock, s)
      return say(sock, s.jid, '👆 Toque em uma opção da enquete acima.')
    }
    // mudou o texto com as opções prontas na tela: monta de novo com o texto novo
    if (p.text && s.stage === 'compose-pick') {
      applyText(s, p.text)
      delete p.text
      return askComposePick(sock, s, true)
    }
    // mandou a foto e já disse o que quer (texto, som, fundo): pula o "gerar agora ou editar"
    if (s.stage === 'quick' && (p.text || p.sound || p.videoSound || p.noSound || p.bg)) {
      if (p.text && !p.bg && s.hasBg) p.bg = 'keep'
      return editFirst(sock, s)
    }
    if (['compose-pick', 'compose-text', 'bg-choice', 'cut-confirm', 'meme-ai-pick', 'draw-confirm', 'meme-idea', 'draw-idea', 'media-switch', 'find-type', 'find-input', 'find-pick', 'quick'].includes(s.stage)) {
      // ainda não chegou na parte do texto ou do som: só guarda e lembra a etapa
      if (p.text || p.sound || p.videoSound || p.noSound) return say(sock, s.jid, '👍 Anotado! Primeiro, toque em uma opção da enquete acima 👆')
      return
    }
    if (p.text && ['text-choice', 'text-where', 'text-input'].includes(s.stage)) {
      const had = !!s.aiOptions
      applyText(s, p.text)
      delete p.text
      if (had) await sendMemePreview(sock, s)
      return askSound(sock, s)
    }
    let changed = false
    if (p.text) {
      applyText(s, p.text)
      delete p.text
      changed = true
    }
    if (p.sound || p.videoSound || p.noSound) {
      s.audio = null
      return askSound(sock, s)
    }
    if (p.generate && s.media) {
      delete p.generate
      return generate(sock, s)
    }
    if (changed && (s.stage === 'sound-choice' || s.stage === 'sound-confirm')) return say(sock, s.jid, '👆 Texto atualizado. Agora toque em uma opção da enquete acima.')
  }

  /** Meme por IA: a pessoa conta a situação, a IA escolhe 3 memes famosos com texto. */
  async function memeFromIdea(sock, s, idea) {
    s.idea = idea.slice(0, 200)
    await say(sock, s.jid, '😂 Pensando no meme…')
    const options = await memeAi?.meme(s.idea).catch((e) => e)
    if (!Array.isArray(options) || !options.length) {
      s.stage = 'meme-idea'
      return say(sock, s.jid, `⚠️ ${options?.message || 'Não consegui criar agora.'} Tente descrever de outro jeito.${BACK_HINT}`)
    }
    s.aiOptions = options.slice(0, 3)
    s.collageSent = false
    return askMemeOptions(sock, s)
  }

  /** Primeiro quadro da imagem/GIF com o texto do meme, em PNG 512×512. */
  async function stillWithText(buf, top, bottom) {
    const frame = await sharp(buf, { animated: false, limitInputPixels: 40_000_000 }).png().toBuffer()
    const text = top && bottom ? `${top}\n${bottom}` : top || bottom || null
    const st = await makeSticker({ data: frame, kind: 'image', ext: 'png', text, textPosition: top && bottom ? 'both' : top ? 'top' : 'bottom' })
    return sharp(st.webp).png().toBuffer()
  }

  /** Uma imagem com as opções lado a lado, numeradas, para a pessoa ver antes de escolher. */
  async function optionsCollage(options) {
    const tiles = []
    for (const o of options) {
      try {
        const r = await fetch(SITE + o.image)
        if (!r.ok) throw new Error('imagem')
        tiles.push(await stillWithText(Buffer.from(await r.arrayBuffer()), '', ''))
      } catch {
        tiles.push(null)
      }
    }
    if (!tiles.some(Boolean)) return null
    const T = 512, G = 16
    const W = tiles.length * T + (tiles.length + 1) * G
    const layers = []
    tiles.forEach((t, i) => {
      const left = G + i * (T + G)
      if (t) layers.push({ input: t, left, top: G })
      const badge = Buffer.from(`<svg width="72" height="72"><circle cx="36" cy="36" r="34" fill="#c2501b" stroke="#fff" stroke-width="4"/><text x="36" y="50" font-size="40" font-family="Arial, sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text></svg>`)
      layers.push({ input: badge, left: left + 8, top: G + 8 })
    })
    return sharp({ create: { width: W, height: T + 2 * G, channels: 3, background: '#eeeeeb' } }).composite(layers).jpeg({ quality: 82 }).toBuffer()
  }

  /** Prévia do meme com o texto escolhido (GIF: primeiro quadro). */
  async function sendMemePreview(sock, s) {
    try {
      const base = s.previewBase ? Buffer.from(await (await fetch(SITE + s.previewBase)).arrayBuffer()) : s.media.data
      const [top, bottom] = s.textPosition === 'both' ? s.text.split('\n') : s.textPosition === 'top' ? [s.text, ''] : ['', s.text || '']
      const png = await stillWithText(base, top, bottom)
      await sock.sendMessage(s.jid, { image: png, caption: s.media.type === 'gif' ? '👆 Ficou assim (vai ficar animado)' : '👆 Ficou assim' })
    } catch (e) {
      log.error?.('prévia do meme', e?.message)
    }
  }

  async function askMemeOptions(sock, s) {
    s.stage = 'meme-ai-pick'
    s.text = null
    s.audio = null
    if (!s.collageSent) {
      const img = await optionsCollage(s.aiOptions).catch(() => null)
      if (img) await sock.sendMessage(s.jid, { image: img, caption: s.aiOptions.length > 1 ? `👆 Opções de 1 a ${s.aiOptions.length}` : '👆 Opção 1' }).catch(() => {})
      s.collageSent = true
    }
    const labels = s.aiOptions.map((o, i) => `${i + 1}. ${shortTitle(o.title, 'Opção ' + (i + 1))}`)
    await ask(sock, s, 'Escolha a imagem', [...labels, OPT.moreIdeas, OPT.newIdea, OPT.back])
  }

  /** Imagem por IA: a pessoa descreve, a IA desenha; depois segue o caminho normal da foto. */
  async function drawFromIdea(sock, s, idea) {
    s.idea = idea.slice(0, 200)
    await say(sock, s.jid, '🎨 Desenhando… (uns segundos)')
    const img = await memeAi?.image(s.idea).catch((e) => e)
    if (!Buffer.isBuffer(img)) {
      s.stage = 'draw-idea'
      return say(sock, s.jid, `⚠️ ${img?.message || 'Não consegui desenhar agora.'} Tente outra ideia.${BACK_HINT}`)
    }
    Object.assign(s, { media: { type: 'image', ext: 'jpg', data: img }, hasBg: cutoutAvailable(), steps: null })
    s.origMedia = s.media
    await sock.sendMessage(s.jid, { image: img }).catch(() => {})
    s.stage = 'draw-confirm'
    return ask(sock, s, '👆 Ficou assim. Vamos usar?', [OPT.useDrawing, OPT.drawAgain, OPT.newIdea, OPT.back], '')
  }

  /* ---------- pesquisar imagem ou vídeo na internet ---------- */
  async function askFindType(sock, s) {
    s.stage = 'find-type'
    await ask(sock, s, s.presetQuery ? `🔎 Procurar "${s.presetQuery.slice(0, 40)}" como:` : 'O que você quer procurar?', [OPT.findImage, OPT.findVideo, OPT.back])
  }
  /** Pedido solto ("jacaré dançando"): se o tipo já é claro, busca direto; senão pergunta imagem ou vídeo. */
  async function startFind(sock, s, text, kind = 'any', en = '') {
    s.presetQuery = text.replace(/^\s*(quero|queria|procura|procure|busca|busque|acha|ache|me (manda|mande))\s+(um|uma|o|a)?\s*/i, '').trim().slice(0, 80) || text.slice(0, 80)
    s.findEn = en || ''
    s.findGif = kind === 'gif'
    if (kind === 'video' || kind === 'gif' || kind === 'image') {
      s.findType = kind === 'image' ? 'image' : 'video'
      const q = s.presetQuery
      s.presetQuery = null
      return runFind(sock, s, q)
    }
    return askFindType(sock, s)
  }
  async function askFindInput(sock, s) {
    s.stage = 'find-input'
    await say(sock, s.jid, s.findType === 'video'
      ? `🔎 *Digite o vídeo que procura*\n_Ex.: gato dançando, faustão, neymar caindo_${BACK_HINT}`
      : `🔎 *Digite a imagem que procura*\n_Ex.: cachorro de óculos, chaves, bolsonaro rindo_${BACK_HINT}`)
  }
  /** Busca (imagens: Google; vídeos: clipes com som, ou GIFs se não houver). */
  async function runFind(sock, s, q) {
    s.findQuery = q.slice(0, 80)
    await say(sock, s.jid, s.compose ? '🔎 Procurando e montando as opções…' : '🔎 Procurando…')
    let items = []
    try {
      items = s.findType === 'video' ? await memeAi.videos(s.findQuery, { en: s.findEn, gif: s.findGif }) : await memeAi.images(s.findQuery, { en: s.findEn })
    } catch (e) {
      log.error?.('busca', e?.message)
    }
    if (!items?.length) {
      s.stage = 'find-input'
      return say(sock, s.jid, `😕 Não achei nada para "${s.findQuery}". Tente outras palavras.${BACK_HINT}`)
    }
    items = await checkResults(s.findQuery, items)
    // pediu vídeo: os que têm som vêm primeiro (mantendo a ordem da IA entre eles)
    if (s.findType === 'video' && !s.findGif) items = [...items.filter((it) => it.sound), ...items.filter((it) => !it.sound)]
    if (!items.length) {
      s.stage = 'find-input'
      return say(sock, s.jid, `😕 Não achei nada que abrisse para "${s.findQuery}". Tente outras palavras.${BACK_HINT}`)
    }
    s.findItems = items.slice(0, 12)
    s.findPage = 0
    if (s.compose) return askComposePick(sock, s, true)
    // pediu vídeo mas só achou GIF: avisa que vem sem som (o som dá para pôr depois)
    if (s.findType === 'video' && !s.findGif && !s.findItems.some((it) => it.sound)) await say(sock, s.jid, `🔇 Não achei vídeo *com som* de "${s.findQuery}". Achei GIFs; o som você escolhe depois.`)
    return askFindPick(sock, s, true)
  }
  /**
   * Só mostra o que abre: baixa as miniaturas (em paralelo) e descarta as quebradas.
   * Depois a IA de visão olha as miniaturas: as que combinam com a busca vêm primeiro,
   * as que não têm nada a ver (ou impróprias) saem quando sobram opções boas.
   */
  async function checkResults(q, items) {
    const ok = (await Promise.all(items.slice(0, 16).map(async (it) => {
      try {
        const r = await fetch(it.thumb.startsWith('https://') ? it.thumb : SITE + it.thumb, { signal: AbortSignal.timeout(10_000) })
        if (!r.ok) return null
        const raw = Buffer.from(await r.arrayBuffer())
        const img = sharp(raw, { animated: false, limitInputPixels: 40_000_000 })
        const tile = await img.clone().resize(512, 512, { fit: 'cover' }).png().toBuffer()
        const small = await img.clone().resize(256, 256, { fit: 'cover' }).jpeg({ quality: 70 }).toBuffer()
        return { ...it, tile, small, raw: raw.length < 3e6 ? raw : null }
      } catch {
        return null
      }
    }))).filter(Boolean)
    if (ok.length < 3 || !memeAi?.rank) return ok
    const res = await memeAi.rank(q, ok.map((it) => it.small)).catch(() => null)
    if (!res?.order) return ok
    const bad = new Set(res.bad || [])
    const good = res.order.filter((n) => !bad.has(n)).map((n) => ok[n - 1])
    const rest = ok.filter((_, i) => !res.order.includes(i + 1) && !bad.has(i + 1))
    const out = [...good, ...rest]
    log.log?.(`busca "${q}": ${ok.length} abriram, ${good.length} combinam, ${bad.size} fora`)
    // nunca fica sem opção: se a IA descartou quase tudo, mostra o que abriu (as fontes já filtram conteúdo impróprio)
    return out.length >= 2 ? out : ok
  }
  /** Mostra 4 resultados numerados numa imagem e pergunta qual. */
  async function askFindPick(sock, s, send = true) {
    const page = s.findItems.slice(s.findPage * 4, s.findPage * 4 + 4)
    if (send) {
      const img = await resultsCollage(page.map((it) => it.tile || it.thumb)).catch(() => null)
      if (img) await sock.sendMessage(s.jid, { image: img, caption: `👆 Opções de 1 a ${page.length}` }).catch(() => {})
    }
    s.stage = 'find-pick'
    const labels = page.map((it, i) => `${i + 1}. ${s.findType === 'video' && !s.findGif && !it.sound ? '🔇 ' : ''}${shortTitle(it.title, (s.findType === 'video' ? 'Vídeo ' : 'Imagem ') + (i + 1))}`)
    const opts = [...labels]
    if (s.findItems.length > 4) opts.push(OPT.moreResults)
    opts.push(OPT.newSearch, OPT.back)
    s.findPageItems = page
    // já começa a baixar os vídeos do TikTok desta página: a escolha fica instantânea
    s.prefetch ||= new Map()
    for (const it of page) if (it.page && !s.prefetch.has(it.page)) s.prefetch.set(it.page, tiktokDownload(it.page, 'video').then((r) => r.data).catch(() => null))
    await ask(sock, s, s.findType === 'video' ? 'Escolha o vídeo' : 'Escolha a imagem', opts)
  }
  async function resultsCollage(urls) {
    const tiles = []
    for (const u of urls) {
      try {
        if (Buffer.isBuffer(u)) {
          tiles.push(u)
          continue
        }
        const r = await fetch(u.startsWith('https://') ? u : SITE + u, { signal: AbortSignal.timeout(15_000) })
        if (!r.ok) throw new Error('imagem')
        tiles.push(await sharp(Buffer.from(await r.arrayBuffer()), { animated: false, limitInputPixels: 40_000_000 }).resize(512, 512, { fit: 'cover' }).png().toBuffer())
      } catch {
        tiles.push(null)
      }
    }
    if (!tiles.some(Boolean)) return null
    const T = 512, G = 16
    const layers = []
    tiles.forEach((t, i) => {
      const left = G + i * (T + G)
      if (t) layers.push({ input: t, left, top: G })
      const badge = Buffer.from(`<svg width="72" height="72"><circle cx="36" cy="36" r="34" fill="#c2501b" stroke="#fff" stroke-width="4"/><text x="36" y="50" font-size="40" font-family="Arial, sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text></svg>`)
      layers.push({ input: badge, left: left + 8, top: G + 8 })
    })
    return sharp({ create: { width: tiles.length * T + (tiles.length + 1) * G, height: T + 2 * G, channels: 3, background: '#eeeeeb' } }).composite(layers).jpeg({ quality: 80 }).toBuffer()
  }
  /** Baixa o resultado escolhido (TikTok pelo yt-dlp; o resto pelo site). @returns mídia ou null */
  async function fetchFound(s, item) {
    // o arquivo original às vezes bloqueia download; aí usa a miniatura (a mesma que apareceu na lista)
    let data
    if (item.page) data = await (s.prefetch?.get(item.page) || tiktokDownload(item.page, 'video').then((r) => r.data)).catch(() => null)
    s.prefetch = null
    for (const u of data ? [] : [item.full, s.findType === 'video' ? null : item.thumb].filter(Boolean)) {
      try {
        const r = await fetch(u.startsWith('https://') ? u : SITE + u, { signal: AbortSignal.timeout(20_000) })
        if (!r.ok) throw new Error('baixar')
        const b = Buffer.from(await r.arrayBuffer())
        if (b.length > MAX_MEDIA || b.length < 200) throw new Error('tamanho')
        data = b
        break
      } catch {
        /* tenta o próximo */
      }
    }
    if (!data) return null
    const head = data.subarray(0, 12).toString('latin1')
    if (head.startsWith('GIF8')) return { type: 'gif', ext: 'gif', data }
    if (head.includes('ftyp') || head.startsWith('\x1aE')) return { type: 'video', ext: head.includes('ftyp') ? 'mp4' : 'webm', data }
    try {
      return { type: 'image', ext: 'png', data: await sharp(data, { animated: false, limitInputPixels: 40_000_000 }).png().toBuffer() }
    } catch {
      return null
    }
  }

  /** Baixa o escolhido e segue o caminho normal (foto: fundo, texto, som; vídeo/GIF: texto, som). */
  async function useFound(sock, s, item) {
    await say(sock, s.jid, '⏬ Baixando…')
    const media = await fetchFound(s, item)
    if (!media) {
      s.stage = 'find-pick'
      await say(sock, s.jid, '⚠️ Não consegui baixar esse. Escolha outro 👇')
      return askFindPick(sock, s, false)
    }
    Object.assign(s, { media, origMedia: media, hasBg: media.type === 'image' && cutoutAvailable(), steps: null, videoAudio: undefined, text: null, audio: null, quick: false })
    return begin(sock, s)
  }

  /* ---------- pedido completo ("batman dizendo X com bom dia embaixo"): busca, põe o texto, mostra 3 prontas ---------- */
  async function startCompose(sock, s, a, textA, said) {
    s.compose = true
    if (textA) applyText(s, textA)
    else Object.assign(s, { text: null, textPosition: 'bottom' })
    s.findEn = a.en || ''
    s.findGif = a.kind === 'gif'
    s.findType = a.kind === 'video' || a.kind === 'gif' ? 'video' : 'image'
    return runFind(sock, s, a.query || said)
  }
  const textParts = (s) => (s.textPosition === 'both' ? (s.text || '').split('\n') : s.textPosition === 'top' ? [s.text || '', ''] : ['', s.text || ''])
  /** As 3 opções já com o texto, numa imagem só; a pessoa escolhe e sai a figurinha. */
  async function askComposePick(sock, s, send = true) {
    const page = s.findItems.slice(s.findPage * 3, s.findPage * 3 + 3)
    s.findPageItems = page
    if (send) {
      const [top, bottom] = textParts(s)
      const tiles = await Promise.all(page.map((it) => stillWithText(it.raw || it.tile, top, bottom).catch(() => it.tile || null)))
      const img = await resultsCollage(tiles).catch(() => null)
      const notes = [s.findType === 'video' ? 'vão ficar animadas' : '', s.pending?.bg === 'cut' ? 'o fundo sai quando gerar' : ''].filter(Boolean).join(' · ')
      if (img) await sock.sendMessage(s.jid, { image: img, caption: `👆 ${page.length > 1 ? `Opções de 1 a ${page.length}` : 'Opção 1'}${notes ? ` (${notes})` : ''}` }).catch(() => {})
    }
    s.stage = 'compose-pick'
    const labels = page.map((it, i) => `${i + 1}. ${s.findType === 'video' && !s.findGif && !it.sound ? '🔇 ' : ''}${shortTitle(it.title, (s.findType === 'video' ? 'Vídeo ' : 'Imagem ') + (i + 1))}`)
    const opts = [...labels]
    if (s.findItems.length > 3) opts.push(OPT.moreIdeas)
    opts.push(s.text ? OPT.changeText : OPT.addText, OPT.newSearch)
    s.prefetch ||= new Map()
    for (const it of page) if (it.page && !s.prefetch.has(it.page)) s.prefetch.set(it.page, tiktokDownload(it.page, 'video').then((r) => r.data).catch(() => null))
    await ask(sock, s, 'Escolha a figurinha', opts)
  }
  /** Escolheu uma das prontas: baixa, recorta se pediu, põe o som (o do vídeo ou o pedido) e gera. */
  async function useComposed(sock, s, item) {
    await say(sock, s.jid, '⏬ Baixando…')
    const media = await fetchFound(s, item)
    if (!media) {
      await say(sock, s.jid, '⚠️ Não consegui baixar essa. Escolha outra 👇')
      return askComposePick(sock, s, false)
    }
    Object.assign(s, { media, origMedia: media, hasBg: false, steps: null, videoAudio: undefined, audio: null, quick: false })
    const p = (s.pending ||= {})
    if (p.bg === 'cut' && media.type === 'image' && cutoutAvailable()) {
      delete p.bg
      s.stage = 'cutting'
      await say(sock, s.jid, '✂️ Tirando o fundo… (uns 15 segundos)')
      const job = queue.then(async () => {
        try {
          s.media = { ...media, data: await removeBackground(media.data), ext: 'png' }
        } catch (e) {
          log.error?.('recorte', e?.message)
        }
      })
      queue = job.catch(() => {})
      await job
    }
    if (p.sound || p.videoSound || p.noSound) return askSound(sock, s)
    // vídeo com som (TikTok, clipe): vai com o som dele
    if (media.type === 'video') s.audio = await videoSound(s)
    return generate(sock, s)
  }

  /** "meme ..." ou "desenhe ..." fora de uma conversa. Devolve true se tratou. */
  async function startAi(sock, m, user, jid) {
    const raw = textOf(m).trim()
    const t = norm(raw)
    const meme = /^memes?\b/.test(t)
    const draw = /^(desenh|gera(r)? (uma )?imagem|cria(r)? (uma )?imagem)/.test(t)
    if (!meme && !draw) return false
    if (!memeAi) return false
    // com a IA ligada, pedido com detalhes ("meme do gato com som do faustão") vai para ela, que separa as partes
    if (agent && (t.split(/\s+/).length > 4 || /\b(som|audio|texto|escrit|escreve|frase|legenda|fundo|vine|risada)/.test(t))) return false
    if (remaining(user) <= 0) {
      await limitReached(sock, user, jid, m)
      return true
    }
    const old = sessions.get(user)
    if (old) end(old)
    const s = { user, jid, stage: meme ? 'meme-idea' : 'draw-idea' }
    sessions.set(user, s)
    touch(s)
    // o que vem depois da palavra-chave é a ideia
    const idea = raw.replace(/^\s*(memes?|desenh\S*|gerar? (uma )?imagem( de)?|criar? (uma )?imagem( de)?)\s*(de|do|da|dos|das|sobre|com|:)?\s*/i, '').trim()
    // desenho por IA desligado: "desenhe um gato" vira busca de "um gato"
    if (!meme) return (idea.length >= 3 ? startFind(sock, s, idea) : askFindType(sock, s)).then(() => true)
    if (idea.length >= 3) return memeFromIdea(sock, s, idea).then(() => true)
    await say(sock, jid, meme
      ? `😂 Descreva a situação do meme\n_Ex.: quando o pix cai e eu já gasto tudo_${BACK_HINT}`
      : `🎨 Descreva a imagem\n_Ex.: um gato de óculos escuros tomando café_${BACK_HINT}`)
    return true
  }

  const AUDIO_ASK = `🎤 *Mande o som*\n\n• Grave um áudio segurando o microfone\n• Ou envie um áudio, música ou vídeo (uso o som dele)\n\n⏱️ Até ${STICKER_AUDIO_MAX} segundos${BACK_HINT}`
  const isBack = (m) => norm(textOf(m)) === 'voltar'

  const POLL_STAGES = ['quick', 'sound-pick', 'text-where', 'find-type', 'find-pick', 'compose-pick', 'start-menu', 'meme-ai-pick', 'draw-confirm', 'bg-choice', 'cut-confirm', 'text-choice', 'sound-choice', 'sound-confirm', 'media-switch', 'pay-choice']

  /** Texto digitado direto na etapa do texto: uma linha vai embaixo (ou em cima, se escolheu); duas linhas, em cima e embaixo. */
  function typedText(s, t) {
    const lines = t.split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
    if (lines.length >= 2) {
      s.text = `${lines[0].slice(0, 40)}\n${lines.slice(1).join(' ').slice(0, 40)}`
      s.textPosition = 'both'
    } else {
      s.text = (lines[0] || '').slice(0, 40)
      if (s.textPosition !== 'top') s.textPosition = 'bottom'
    }
  }
  // parece texto para a figurinha (e não pergunta ou pedido para a IA)
  const looksLikeCaption = (t) => t.length <= 80 && !t.includes('?') && !/^(voltar|cancelar|sair|parar|ajuda)$/i.test(t.trim()) && !/\b(tira|tirar|remove|som|audio|áudio|fundo|gera|gerar|manda|mande)\b/i.test(t)

  async function step(sock, s, m, vote) {
    touch(s)
    const jid = s.jid
    const a = answerFrom(s, m, vote)
    // escreveu em vez de tocar na enquete (pergunta, dúvida): a IA ajuda e lembra a etapa
    const typed = !vote && textOf(m).trim()
    const aiStage = () => `${(s.question || '').replace(/\n/g, ' ')} (enquete com: ${(s.options || []).join(' | ')})`
    // na etapa do texto, o que a pessoa digita é o texto da figurinha
    if (typed && !a && ['text-choice', 'text-where'].includes(s.stage) && looksLikeCaption(typed)) {
      typedText(s, typed)
      if (s.aiOptions) await sendMemePreview(sock, s)
      return askSound(sock, s)
    }
    // pagamento: "paguei" é conferido no banco, nunca aceito pela palavra
    if (typed && !a && s.stage === 'pay-choice' && PAID_WORDS.test(typed)) return checkPaidNow(sock, s.user, jid)
    if (typed && !a && POLL_STAGES.includes(s.stage)) return runAgent(sock, m, s.user, jid, typed)
    if (typed && s.stage === 'audio-input' && !isBack(m) && !/v[ií]deo/i.test(typed)) return runAgent(sock, m, s.user, jid, typed)

    switch (s.stage) {
      case 'after': {
        if (!a) return
        if (a === OPT.fresh) {
          end(s)
          return say(sock, jid, '📷 Mande a foto, vídeo ou GIF.')
        }
        const last = lastMedia.get(s.user)
        if (remaining(s.user) <= 0) {
          end(s)
          return limitReached(sock, s.user, jid)
        }
        if (!last) {
          end(s)
          return say(sock, jid, '⏰ Essa já expirou. Mande a foto ou vídeo de novo.')
        }
        Object.assign(s, { media: last.media, origMedia: last.media, hasBg: last.hasBg, steps: null })
        return begin(sock, s)
      }

      case 'start-menu':
        if (!a) return
        if (a === OPT.useMine) {
          end(s)
          return say(sock, jid, '📷 Manda a foto, vídeo ou GIF que eu transformo em figurinha.')
        }
        if (remaining(s.user) <= 0) {
          end(s)
          return limitReached(sock, s.user, jid)
        }
        s.fromMenu = true
        if (a === OPT.findMedia) return askFindType(sock, s)
        if (a === OPT.aiMeme) {
          s.stage = 'meme-idea'
          return say(sock, jid, `😂 Descreva a situação do meme\n_Ex.: quando o pix cai e eu já gasto tudo_${BACK_HINT}`)
        }
        return askFindType(sock, s)

      case 'quick':
        if (!a) return
        if (a === s.quickUse) {
          s.text = null
          s.audio = s.media?.type === 'video' ? await videoSound(s) : null
          return generate(sock, s)
        }
        return editFirst(sock, s)

      case 'find-type':
        if (!a) return
        if (a === OPT.back) {
          end(s)
          return startMenu(sock, s.user, jid)
        }
        s.findType = a === OPT.findVideo ? 'video' : 'image'
        if (s.presetQuery) {
          const q = s.presetQuery
          s.presetQuery = null
          return runFind(sock, s, q)
        }
        return askFindInput(sock, s)

      case 'find-input': {
        if (vote) return
        if (isBack(m)) return s.compose && s.findItems?.length ? askComposePick(sock, s, false) : askFindType(sock, s)
        const q = textOf(m).trim()
        if (!q) return
        // a IA ajusta o que foi digitado (nome do meme, erro de digitação, versão em inglês)
        const opt = await memeAi?.query?.(q).catch(() => null)
        s.findEn = opt?.en || ''
        s.findGif = false
        return runFind(sock, s, opt?.query || q)
      }

      case 'compose-pick': {
        if (!a) return
        if (a === OPT.newSearch) return askFindInput(sock, s)
        if (a === OPT.changeText || a === OPT.addText) {
          s.stage = 'compose-text'
          return say(sock, jid, `✏️ *Digite o novo texto*\n_1 linha: embaixo · 2 linhas: em cima e embaixo_${BACK_HINT}`)
        }
        if (a === OPT.moreIdeas) {
          s.findPage = (s.findPage + 1) * 3 < s.findItems.length ? s.findPage + 1 : 0
          return askComposePick(sock, s)
        }
        const item = s.findPageItems?.[s.options.indexOf(a)]
        if (!item) return
        return useComposed(sock, s, item)
      }

      case 'compose-text': {
        if (vote) return
        if (isBack(m)) return askComposePick(sock, s, false)
        const t = textOf(m).trim()
        if (!t) return
        typedText(s, t)
        return askComposePick(sock, s, true)
      }

      case 'find-pick': {
        if (!a) return
        if (a === OPT.back) return askFindType(sock, s)
        if (a === OPT.newSearch) return askFindInput(sock, s)
        if (a === OPT.moreResults) {
          s.findPage = (s.findPage + 1) * 4 < s.findItems.length ? s.findPage + 1 : 0
          return askFindPick(sock, s)
        }
        const item = s.findPageItems?.[s.options.indexOf(a)]
        if (!item) return
        return useFound(sock, s, item)
      }

      case 'meme-idea': {
        if (vote) return
        if (isBack(m)) {
          end(s)
          if (s.fromMenu) return startMenu(sock, s.user, jid)
          return say(sock, jid, '✔️ Cancelado. Mande uma foto ou vídeo quando quiser.')
        }
        const idea = textOf(m).trim()
        if (!idea) return
        return memeFromIdea(sock, s, idea)
      }

      case 'meme-ai-pick': {
        if (!a) return
        if (a === OPT.back) {
          end(s)
          return startMenu(sock, s.user, jid, 'O que você quer fazer? 👇')
        }
        if (a === OPT.moreIdeas) return memeFromIdea(sock, s, s.idea)
        if (a === OPT.newIdea) {
          s.stage = 'meme-idea'
          return say(sock, jid, `😂 Descreva a situação do meme\n_Ex.: quando o pix cai e eu já gasto tudo_${BACK_HINT}`)
        }
        const opt = s.aiOptions?.[s.options.indexOf(a)]
        if (!opt) return
        let data
        let gif = opt.kind === 'gif' && opt.media
        const get = async (u) => {
          const r = await fetch(SITE + u)
          if (!r.ok) throw new Error('imagem')
          const b = Buffer.from(await r.arrayBuffer())
          if (b.length > MAX_MEDIA) throw new Error('grande')
          return b
        }
        try {
          if (opt.kind === 'web') {
            // imagem da internet: a original (melhor, pode ser GIF); se o site bloquear, a miniatura do Google
            data = await get(opt.media).catch(() => get(opt.image))
            if (data.subarray(0, 4).toString('latin1') === 'GIF8') gif = true
            // qualquer outro formato (webp, png, avif…) vira PNG para o ffmpeg não tropeçar
            else data = await sharp(data, { animated: false, limitInputPixels: 40_000_000 }).png().toBuffer()
          } else {
            data = await get(gif ? opt.media : opt.image)
          }
        } catch {
          return say(sock, jid, '⚠️ Não consegui abrir esse meme agora. Escolha outro.')
        }
        const ext = opt.kind === 'web' ? (gif ? 'gif' : 'png') : gif ? (/\.(mp4|webm)/i.test(decodeURIComponent(opt.media)) ? 'mp4' : 'gif') : 'jpg'
        Object.assign(s, { media: { type: gif ? 'gif' : 'image', ext, data }, hasBg: false, steps: ['text', 'sound'], audio: null })
        s.stillPreview = gif ? opt.image : null
        s.origMedia = s.media
        s.suggest = opt.top || opt.bottom ? { top: opt.top || '', bottom: opt.bottom || '' } : null
        s.previewBase = gif && opt.kind !== 'web' ? opt.image : null
        s.text = null
        if (s.pending?.text) {
          applyText(s, s.pending.text)
          delete s.pending.text
          await sendMemePreview(sock, s)
          return askSound(sock, s)
        }
        return askText(sock, s)
      }

      case 'draw-idea': {
        if (vote) return
        if (isBack(m)) {
          end(s)
          if (s.fromMenu) return startMenu(sock, s.user, jid)
          return say(sock, jid, '✔️ Cancelado. Mande uma foto ou vídeo quando quiser.')
        }
        const idea = textOf(m).trim()
        if (!idea) return
        return drawFromIdea(sock, s, idea)
      }

      case 'draw-confirm':
        if (!a) return
        if (a === OPT.back) {
          end(s)
          return startMenu(sock, s.user, jid, 'O que você quer fazer? 👇')
        }
        if (a === OPT.drawAgain) return drawFromIdea(sock, s, s.idea)
        if (a === OPT.newIdea) {
          s.stage = 'draw-idea'
          return say(sock, jid, `🎨 Descreva a imagem\n_Ex.: um gato de óculos escuros tomando café_${BACK_HINT}`)
        }
        s.steps = null
        s.noQuick = true
        return begin(sock, s)

      case 'bg-choice': {
        if (!a) return
        if (a === OPT.back) return askQuick(sock, s)
        if (a !== OPT.cutBg) return askText(sock, s)
        s.stage = 'cutting'
        await say(sock, jid, '✂️ Tirando o fundo… (uns 15 segundos)')
        let cut = false
        const job = queue.then(async () => {
          try {
            s.media = { ...s.origMedia, data: await removeBackground(s.origMedia.data), ext: 'png' }
            cut = true
          } catch (e) {
            log.error?.('recorte', e?.message)
          }
        })
        queue = job.catch(() => {})
        await job
        if (!cut) {
          await say(sock, jid, '⚠️ Não consegui tirar o fundo dessa foto. Vou usar a foto inteira.')
          return askText(sock, s)
        }
        await sock.sendMessage(jid, { image: s.media.data }).catch(() => {})
        s.stage = 'cut-confirm'
        return ask(sock, s, '👆 Ficou assim. Está bom?', [OPT.cutOk, OPT.cutUndo], '')
      }

      case 'cut-confirm':
        if (!a) return
        if (a === OPT.back) return askBg(sock, s)
        if (a === OPT.cutUndo) s.media = s.origMedia
        return askText(sock, s)

      case 'text-choice':
        if (!a) return
        if (a === OPT.back) return backFromText(sock, s)
        if (a === OPT.noText) return askSound(sock, s)
        return askTextWhere(sock, s)

      case 'text-where':
        if (!a) return
        if (a === OPT.back) return askText(sock, s)
        if (a.startsWith('💡') && s.suggest) {
          applyText(s, s.suggest)
          await sendMemePreview(sock, s)
          return askSound(sock, s)
        }
        s.textPosition = a === OPT.textTop ? 'top' : a === OPT.textBoth ? 'both' : 'bottom'
        s.stage = 'text-input'
        s.topLine = null
        return say(sock, jid, s.textPosition === 'both'
          ? `✍️ Digite o texto de *cima*${BACK_HINT}`
          : `✍️ Digite o texto (até 40 letras)${BACK_HINT}`)

      case 'text-input': {
        if (vote) return
        if (isBack(m)) {
          // na linha de baixo, voltar refaz a de cima
          if (s.textPosition === 'both' && s.topLine) {
            s.topLine = null
            return say(sock, jid, `✍️ Digite o texto de *cima*${BACK_HINT}`)
          }
          return askTextWhere(sock, s)
        }
        const t = textOf(m).trim()
        if (!t) return
        if (s.textPosition === 'both') {
          const lines = t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
          // mandou as duas de uma vez (uma embaixo da outra): aceita
          if (!s.topLine && lines.length >= 2) {
            s.text = `${lines[0].slice(0, 40)}\n${lines.slice(1).join(' ').slice(0, 40)}`
            return askSound(sock, s)
          }
          if (!s.topLine) {
            s.topLine = t.replace(/\s+/g, ' ').slice(0, 40)
            return say(sock, jid, `✍️ Agora o texto de *baixo*${BACK_HINT}`)
          }
          s.text = `${s.topLine}\n${t.replace(/\s+/g, ' ').slice(0, 40)}`
          s.topLine = null
        } else {
          s.text = t.replace(/\s+/g, ' ').slice(0, 40)
        }
        if (s.aiOptions) await sendMemePreview(sock, s)
        return askSound(sock, s)
      }

      case 'sound-choice':
        if (!a) return
        if (a === OPT.back) return askText(sock, s)
        if (a === OPT.noSound) return generate(sock, s)
        if (a === OPT.videoSound && (await videoSound(s))) return previewAndConfirm(sock, s, s.videoAudio, 'som do vídeo', 'mine')
        if (a === OPT.myAudio) {
          s.stage = 'audio-input'
          return say(sock, jid, AUDIO_ASK)
        }
        s.stage = 'search-input'
        return say(sock, jid, `${SOUND_ASK}${BACK_HINT}`)

      case 'audio-input': {
        if (isBack(m)) return askSound(sock, s)
        // "quero o som do vídeo": usa o do vídeo que ela já mandou
        if (!vote && /v[ií]deo/i.test(textOf(m)) && (await videoSound(s))) return previewAndConfirm(sock, s, s.videoAudio, 'som do vídeo', 'mine')
        const au = audioOf(m) || videoAudioOf(m)
        if (!au) return
        try {
          const ogg = await toStickerAudio(await fetchMedia(sock, m), au.ext, STICKER_AUDIO_MAX)
          return previewAndConfirm(sock, s, ogg, 'seu áudio', 'mine')
        } catch {
          return say(sock, jid, au.video ? '⚠️ Esse vídeo não tem som. Mande um áudio ou outro vídeo.' : '⚠️ Não consegui usar esse áudio. Tente gravar de novo.')
        }
      }

      case 'media-switch': {
        if (!a) return
        const p = s.pending
        s.pending = null
        if (a === OPT.useNew) {
          end(s)
          return startWithMedia(sock, p.m, s.user, jid, p.media)
        }
        Object.assign(s, s.before)
        if (a === OPT.useNewSound) {
          let ogg
          try {
            ogg = await toStickerAudio(await fetchMedia(sock, p.m), p.media.ext, STICKER_AUDIO_MAX)
          } catch {
            await reask(sock, s, '⚠️ Esse vídeo não tem som. Continuando com a anterior 👇')
            return
          }
          // já estava na parte do som: mostra a prévia agora; senão guarda e usa quando chegar lá
          if (['sound-choice', 'audio-input', 'sound-confirm', 'sound-pick', 'search-input'].includes(s.stage)) {
            return previewAndConfirm(sock, s, ogg, 'som do vídeo', 'mine')
          }
          s.audio = ogg
          return reask(sock, s, '🔊 Guardei o som desse vídeo para a figurinha 👇')
        }
        return reask(sock, s, '↩️ Beleza, continuando 👇')
      }

      case 'sound-confirm':
        if (!a) return
        if (a === OPT.ok) return generate(sock, s)
        // o áudio não abriu no celular: manda um arquivo novo
        if (a === OPT.resend && s.audio) return previewAndConfirm(sock, s, s.audio, s.previewTitle || 'som', s.soundKind || 'mine')
        if (a === OPT.back) {
          s.audio = null
          return askSound(sock, s)
        }
        if (a === OPT.otherAudio) {
          s.audio = null
          s.stage = 'audio-input'
          return say(sock, jid, AUDIO_ASK)
        }
        s.audio = null
        if (a === OPT.nextSound) {
          s.foundIdx = (s.foundIdx || 0) + 1
          return playFound(sock, s)
        }
        s.stage = 'search-input'
        return say(sock, jid, `${SOUND_ASK}${BACK_HINT}`)

      case 'sound-pick': {
        if (!a) return
        if (a === OPT.back) {
          s.audio = null
          return askSound(sock, s)
        }
        if (a === OPT.moreSounds) return playFound(sock, s)
        if (a === OPT.resend && s.soundPage?.length) return sendSoundPage(sock, s)
        if (a === OPT.typeSound) {
          s.stage = 'search-input'
          return say(sock, jid, `${SOUND_ASK}${BACK_HINT}`)
        }
        const chosen = s.soundPage?.[s.options.indexOf(a)]
        if (!chosen) return
        s.audio = chosen.ogg
        s.soundKind = 'meme'
        return generate(sock, s)
      }

      case 'search-input': {
        if (vote) return
        if (isBack(m)) return askSound(sock, s)
        const q = textOf(m).trim()
        if (!q) return
        return soundResults(sock, s, q)
      }

      case 'pay-choice': {
        if (!a) return
        end(s)
        if (a === OPT.paySite) return say(sock, jid, `🌐 No site é grátis e sem limite: ${SITE}/criar\nA figurinha chega aqui no WhatsApp.`)
        if (/^👥 Para o grupo/.test(a)) return say(sock, jid, groupPitch(String(sock.user?.id || '').split(':')[0].split('@')[0]))
        const plan = PAY_PLAN(a)
        if (plan) return startPix(sock, s.user, jid, plan, s.resumeMedia)
        return
      }
    }
  }

  async function safeStep(sock, s, m, vote) {
    try {
      await step(sock, s, m, vote)
    } catch (e) {
      log.error?.('conversa', e?.message)
      await say(sock, s.jid, '⚠️ Deu um erro aqui. Tente de novo ou mande *cancelar*.').catch(() => {})
    }
  }


  const welcome = () => `Oi! Sou o Zapfig 🤖\n\n📷 Mande foto, vídeo ou GIF\n✍️ Ou peça escrevendo ou por áudio 🎤\n_Ex.: batman dizendo "eu sou a noite" com BOM DIA embaixo_\n\n👥 Também funciono em grupo: me adicione e mande algo com a legenda *fig*\n\n🎁 ${DAILY_LIMIT} por dia grátis · no site é à vontade: ${SITE}\n\n_feito por Augusto Luiz_`
  const lastReplyAt = new Map()
  const recent = new Map() // pessoa → últimas mensagens (para a IA entender o contexto)
  const REPLY_GAP_MS = 8 * 1000
  const has = (t, words) => t.split(/\s+/).some((w) => words.some((x) => w.startsWith(x)))

  /** Responde mensagens fora de uma conversa: comandos simples ou o menu. */
  async function reply(sock, m, user, jid, c) {
    const t = norm(textOf(m))
    const left = remaining(user)
    const quota = left === Infinity ? 'Você não tem limite.' : `Hoje você ainda pode fazer *${left} de ${DAILY_LIMIT}* aqui.`
    let text
    const raw = textOf(m).trim()
    const greet = !t || /^(oi+|ola|ol[aá]|eae|e ai|opa|bom dia|boa tarde|boa noite|menu|inicio|start|comecar)( .{0,12})?$/.test(t)
    // "criar" (do aviso de novidades) abre a enquete de como criar
    if (/^(criar|cria|crie|criar figurinha|comecar|começar|novidades?)$/.test(t)) return startMenu(sock, user, jid)
    // a mensagem do botão do site ("Oi! Quero fazer uma figurinha") recebe as boas-vindas
    const siteHello = /^oi\b.{0,20}(fazer|criar).{0,10}figurinha$/.test(t)
    const words = t.split(/\s+/).filter(Boolean).length
    // pedido ou pergunta (2+ palavras ou "?"): a IA entende e age; nunca fica sem resposta
    if (!greet && !siteHello && raw && (raw.includes('?') || words >= 2) && !has(t, ['obrigad', 'valeu', 'vlw'])) {
      return runAgent(sock, m, user, jid, raw)
    }
    // boas-vindas e atalhos: várias mensagens seguidas recebem uma resposta só
    const now = Date.now()
    if (now - (lastReplyAt.get(user) || 0) < REPLY_GAP_MS) return
    lastReplyAt.set(user, now)
    const wantsToMake = has(t, ['fazer', 'faz', 'criar', 'cria', 'montar', 'monta', 'gerar', 'transforma', 'como', 'ajuda', 'menu', 'comeca'])
    if (wantsToMake) {
      text = null // cai no menu de boas-vindas
    } else if (has(t, ['som', 'audio', 'barulho'])) {
      text = `🔊 Mande foto, vídeo ou GIF: o som você escolhe no fim.\n😂 Ou: *meme* + situação (ex.: _meme quando o pix cai_)`
    } else if (has(t, ['animada', 'gif', 'mexe'])) {
      text = '🎞️ Me mande um vídeo ou GIF que eu transformo em figurinha animada.'
    } else if (has(t, ['lista', 'galeria', 'todas', 'catalogo', 'pacote'])) {
      text = `😂 Escreva *meme* + situação (ex.: _meme segunda-feira_) ou o que procura (ex.: _jacaré dançando_).\nMemes famosos no site: ${SITE}/memes`
    } else if (has(t, ['limite', 'quantas', 'restam', 'sobrou'])) {
      text = `${quota}\nNo site é à vontade: ${SITE}/criar${pix ? '\nPara ficar sem limite aqui, mande *pix*.' : ''}`
    } else if (has(t, ['site', 'link'])) {
      text = `🌐 ${SITE}\n\nCriar: ${SITE}/criar\nMemes com IA: ${SITE}/memes`
    } else if (has(t, ['obrigad', 'valeu', 'vlw', 'top', 'show', 'kkk', 'haha'])) {
      text = 'Tamo junto! 😄 Quando quiser outra, é só mandar.'
    }
    if (!text) {
      text = welcome()
    }
    await say(sock, jid, text, m)
  }

  /** Trata uma mensagem que não é código do site. Devolve true se foi tratada. */
  async function onMessage(sock, m) {
    const jid = m.key.remoteJid
    const user = userKey(m)
    track(user)
    const vote = readVote(sock, m)
    // a conversa é achada pela pessoa ou pela própria enquete (o WhatsApp às vezes manda o voto
    // com outro identificador da pessoa, @lid em vez do número)
    let s = sessions.get(user) || (vote && [...sessions.values()].find((x) => x.pollId === vote.pollId))
    if (vote) {
      if (s && !['generating', 'cutting'].includes(s.stage)) {
        if (vote.unreadable) {
          await say(sock, jid, '😕 Não entendi. Toque em uma opção da enquete.')
          return true
        }
        if (!vote.deselect && vote.pollId !== s.pollId) {
          // votou numa enquete antiga: manda a atual de novo, embaixo
          await reask(sock, s, '👇 Essa enquete é antiga. Responda esta:')
          return true
        }
        await safeStep(sock, s, m, vote)
      } else if (!s && !vote.deselect) {
        log.log?.(`voto sem conversa ativa de ${user}`)
        // enquete de antes do robô reiniciar: diz o motivo
        const why = vote.unknown && Date.now() - BOOT < 30 * 60_000 ? reasonText() : ''
        await say(sock, jid, why ? `🔄 ${why[0].toUpperCase() + why.slice(1)} e perdi essa conversa. Mande a foto ou vídeo de novo, por favor.` : '⏰ Essa conversa expirou. Mande a foto ou vídeo de novo.')
      }
      return true
    }
    // "quer fazer outra?" não prende a pessoa: qualquer outra coisa segue como mensagem nova
    if (s && s.stage === 'after' && !answerFrom(s, m, null)) {
      end(s)
      s = null
    }
    // áudio: na etapa do som é o som da figurinha; fora dela, áudio de voz vira texto (como se tivesse digitado)
    const au = audioOf(m)
    if (au) {
      if (s && ['sound-choice', 'sound-confirm', 'audio-input'].includes(s.stage)) {
        s.stage = 'audio-input'
        await safeStep(sock, s, m, null)
        return true
      }
      if (busy(s)) {
        await say(sock, jid, '⏳ Espera eu terminar a figurinha anterior.', m)
        return true
      }
      if (!au.ptt || au.forwarded) {
        // música ou áudio encaminhado: é som para figurinha, não um pedido falado
        if (s) await reask(sock, s, '🔊 O som entra na etapa do som. Primeiro responda esta 👇')
        else await say(sock, jid, '🔊 Primeiro mande a foto ou vídeo (ou escreva o que quer). O som entra depois.', m)
        return true
      }
      const heard = await hear(sock, m, user, jid, au)
      if (!heard) return true
      m = { ...m, message: { conversation: heard } }
    }
    // "fig" respondendo a uma foto/vídeo (inclusive de visualização única): usa a mídia respondida
    const orig = m
    const quotedMedia = quotedMediaMsg(m)
    if (quotedMedia) m = quotedMedia
    // visualização única que chegou trancada: o WhatsApp não manda a foto para aparelhos conectados
    const vo = viewOnceInfo(m.message)
    if (vo) log.log?.(`visualização única de ${user}${quotedMedia ? ' (respondida com fig)' : ''}: ${vo.locked ? 'sem chave' : 'aberta'} ${shapeOf(m.message).slice(0, 600)}`)
    if (vo?.locked) {
      await say(sock, jid, quotedMedia
        ? '👁️ Essa é de *visualização única* e o WhatsApp não me deixou abrir. Mande a foto ou vídeo de novo sem a visualização única.'
        : '👁️ Foto ou vídeo de *visualização única* às vezes não abre pra mim.\nToque e segure nela → *Responder* → escreva *fig*. Se não der, mande sem a visualização única.', orig)
      return true
    }
    const c = unwrap(m.message)
    if (c.reactionMessage || c.protocolMessage || c.pollUpdateMessage) return true // ignora reações e avisos do sistema
    const media = mediaOf(m)
    // Pix aberto: "paguei" ou foto/print do comprovante só fazem conferir no banco
    const typedNow = textOf(m).trim()
    if (payments.has(user) && typedNow && PAID_WORDS.test(typedNow)) {
      await checkPaidNow(sock, user, jid)
      return true
    }
    if (payments.has(user) && media && media.type === 'image' && remaining(user) <= 0) {
      await checkPaidNow(sock, user, jid, true)
      return true
    }
    if (PAY_WORDS.test(norm(typedNow)) && !(s && ['text-input', 'search-input', 'meme-idea', 'draw-idea', 'find-input'].includes(s.stage))) {
      await offerPix(sock, user, jid)
      return true
    }
    if (media) {
      if (s && ['generating', 'cutting', 'downloading'].includes(s.stage)) {
        await say(sock, jid, '⏳ Termino a anterior primeiro. Depois manda essa de novo.', m)
        return true
      }
      // pedi áudio e veio vídeo: usa o som do vídeo
      if (s && s.stage === 'audio-input' && media.type === 'video') {
        await safeStep(sock, s, m, null)
        return true
      }
      // ainda não tinha imagem (só a enquete de como criar, ou esperando a ideia): começa com essa mídia
      if (s && !s.media && s.stage !== 'media-switch') {
        end(s)
        s = null
      }
      // mídia nova no meio de uma conversa: pergunta o que fazer
      // ainda não escolheu nada (só a primeira pergunta): troca pela mídia nova sem perguntar
      if (s && ['quick', 'bg-choice', 'text-choice'].includes(s.stage) && !s.text && !s.audio && !s.aiOptions) {
        end(s)
        s = null
      }
      if (s && s.stage !== 'media-switch') {
        touch(s)
        s.before = { stage: s.stage, options: s.options, pollId: s.pollId }
        s.pending = { m, media }
        s.stage = 'media-switch'
        const opts = media.type === 'video' ? [OPT.useNew, OPT.useNewSound, OPT.keepOld] : [OPT.useNew, OPT.keepOld]
        await ask(sock, s, 'Mídia nova: o que faço?', opts, '')
        return true
      }
      if (s) end(s)
      await startWithMedia(sock, m, user, jid, media)
      return true
    }
    // pedido novo no meio de outra figurinha ("criar", "meme ...", "desenhe ..."): larga a antiga e começa a nova
    // (menos quando o robô está esperando a pessoa digitar um texto)
    const tNew = norm(textOf(m))
    const fresh = /^(criar|cria|crie|criar figurinha|comecar|novidades?)$/.test(tNew) || /^(memes?|desenh)/.test(tNew)
    if (s && fresh && !['text-input', 'search-input', 'meme-idea', 'draw-idea', 'find-input', 'generating', 'cutting', 'downloading'].includes(s.stage)) {
      end(s)
      s = null
      if (/^(criar|cria|crie|criar figurinha|comecar|novidades?)$/.test(tNew)) {
        await startMenu(sock, user, jid)
        return true
      }
      if (await startAi(sock, m, user, jid)) return true
      await runAgent(sock, m, user, jid, textOf(m).trim())
      return true
    }
    if (s && !c.stickerMessage && !['generating', 'cutting'].includes(s.stage)) {
      if (['cancelar', 'sair', 'parar'].includes(norm(textOf(m)))) {
        end(s)
        await say(sock, jid, '✔️ Cancelado. Mande uma foto ou vídeo quando quiser.')
        return true
      }
      await safeStep(sock, s, m, null)
      return true
    }
    // "meme ..." e "desenhe ...": cria com IA
    if (await startAi(sock, m, user, jid)) return true
    // mensagem solta (texto, áudio, figurinha, contato...): sempre responde, com limite anti-spam
    await reply(sock, m, user, jid, c)
    return true
  }

  return { onMessage, resumeJobs }
}

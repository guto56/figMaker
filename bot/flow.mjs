// Conversa para criar figurinha direto no WhatsApp:
// foto/vídeo/GIF → texto? → som? (meu áudio ou som de meme, com prévia) → figurinha.
// As escolhas são feitas tocando em enquetes; responder com o número ou o texto da opção também vale.
import { downloadMediaMessage, jidNormalizedUser } from '@whiskeysockets/baileys'
import sharp from 'sharp'
import { DAILY_LIMIT, consume, remaining } from './limits.mjs'
import { cutoutAvailable, removeBackground } from './cutout.mjs'
import { STICKER_AUDIO_MAX, makeSticker, toStickerAudio, uniqueOgg } from './maker.mjs'
import { readVote, sendPoll } from './polls.mjs'
import { track } from './users.mjs'

const SITE = (process.env.ZAPFIG_API || 'https://zapfig.site').replace(/\/$/, '')
const SESSION_MS = 10 * 60 * 1000
const MAX_MEDIA = 25 * 1024 * 1024

const MEME_SOUNDS = [
  ['😱 FAAAH', 'FAAAH'],
  ['😐 Bruh', 'bruh'],
  ['😂 Risada do Kiko', 'A risada do kiko'],
  ['💥 Vine boom', 'vine boom'],
]
const OPT = {
  keepBg: '🖼️ Manter a foto',
  cutBg: '✂️ Tirar o fundo',
  cutOk: '✅ Ficou bom',
  cutUndo: '↩️ Usar a foto inteira',
  noText: '➡️ Sem texto',
  textBottom: '⬇️ Texto embaixo',
  textTop: '⬆️ Texto em cima',
  textBoth: '↕️ Em cima e embaixo',
  noSound: '🔇 Sem som',
  myAudio: '🎤 Outro áudio',
  videoSound: '🎬 Som do vídeo',
  memeSound: '🔊 Som de meme',
  ok: '✅ Sim, gerar figurinha',
  otherAudio: '🔁 Mandar outro',
  searchSound: '🔎 Buscar outro',
  otherSound: '🔁 Outro som',
  searchAgain: '🔎 Buscar de novo',
  back: '⬅️ Voltar',
  useMine: '📷 Minha foto ou vídeo',
  aiMeme: '😂 Meme com IA',
  aiDraw: '🎨 Desenhar com IA',
  moreIdeas: '🔁 Outras opções',
  writeMine: '✍️ Escrever o meu',
  newIdea: '✍️ Mudar a ideia',
  drawAgain: '🔁 Desenhar de novo',
  useDrawing: '✅ Usar essa imagem',
  redo: '🔁 Refazer com a mesma foto',
  fresh: '🆕 Nova figurinha',
  useNew: '🆕 Usar a nova',
  useNewSound: '🔊 Só o som dela',
  keepOld: '↩️ Continuar a anterior',
}

const sessions = new Map()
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

function audioOf(m) {
  const c = unwrap(m.message)
  if (c.audioMessage) return { ext: c.audioMessage.ptt ? 'ogg' : (c.audioMessage.mimetype || 'audio/mp4').split('/')[1].split(';')[0], size: Number(c.audioMessage.fileLength || 0) }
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

// fila: uma figurinha gerada por vez (a máquina é pequena)
let queue = Promise.resolve()
let waiting = 0

export function createFlow({ sendSticker, log = console, fetchMedia = download, ai = null, memeAi = null, agent = null }) {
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

  async function say(sock, jid, text, quoted) {
    await sock.sendPresenceUpdate('composing', jid).catch(() => {})
    await sleep(400 + Math.random() * 600)
    await sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined)
  }

  async function ask(sock, s, question, options, hint = 'Toque em uma opção 👇 (ou responda com o número)') {
    s.options = options
    s.question = question
    s.pollId = await sendPoll(sock, s.jid, hint ? `${question}\n${hint}` : question, options)
  }
  // etapas: com foto são 3 (fundo, texto, som); com vídeo, GIF ou figurinha, 2
  const stepsOf = (s) => s.steps || (s.hasBg ? ['bg', 'text', 'sound'] : ['text', 'sound'])
  const stepTitle = (s, key, name) => {
    const list = stepsOf(s)
    return list.length > 1 ? `${list.indexOf(key) + 1}/${list.length} · ${name}` : name
  }
  const BACK_HINT = '\n\n↩️ Digite *voltar* para a etapa anterior'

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
    return s.options.find((o) => norm(o) === t || norm(o).includes(t)) ?? null
  }

  async function searchSounds(q) {
    const r = await fetch(`${SITE}/api/sounds/myinstants?q=${encodeURIComponent(q)}`)
    if (!r.ok) throw new Error('busca de som falhou')
    return (await r.json()).items || []
  }

  async function loadSound(item) {
    const r = await fetch(SITE + item.url)
    if (!r.ok) throw new Error('não baixou o som')
    return toStickerAudio(Buffer.from(await r.arrayBuffer()), 'mp3', STICKER_AUDIO_MAX)
  }

  async function previewAndConfirm(sock, s, ogg, title, kind) {
    s.audio = ogg
    s.soundKind = kind
    log.log?.(`prévia de som (${kind}, ${ogg.length} bytes)`)
    await sock.sendMessage(s.jid, { audio: await uniqueOgg(ogg).catch(() => ogg), mimetype: 'audio/ogg; codecs=opus', ptt: true })
    if (s.pending?.generate) {
      delete s.pending.generate
      return generate(sock, s)
    }
    s.stage = 'sound-confirm'
    const q = kind === 'mine' ? '👆 Ouça a prévia acima\nUsar esse som?' : `👆 Ouça a prévia acima\nUsar "${title.slice(0, 60)}"?`
    await ask(sock, s, q, [OPT.ok, kind === 'mine' ? OPT.otherAudio : OPT.otherSound, OPT.noSound, OPT.back], '')
  }

  const lastMedia = new Map() // pessoa → foto/vídeo da última figurinha (para refazer)

  async function generate(sock, s) {
    s.stage = 'generating'
    const jid = s.jid
    waiting++
    if (waiting > 1) await say(sock, jid, `⏳ ${waiting - 1} na sua frente, já já sai a sua.`)
    else await say(sock, jid, '⏳ Fazendo sua figurinha…')
    const job = queue.then(async () => {
      let ok = false
      try {
        // figurinha recebida sem texto novo: usa o arquivo original (mantém a qualidade)
        const st = s.media.sticker && !s.text
          ? { webp: s.media.sticker, kind: s.media.animated ? 'animated' : 'static' }
          : await makeSticker({ data: s.media.data, kind: s.media.type, ext: s.media.ext, text: s.text, textPosition: s.textPosition })
        const num = await sendSticker(sock, jid, { webp: st.webp, kind: st.kind, ogg: s.audio || null, alt: s.user }, undefined)
        log.log?.(`conversa: figurinha enviada (${st.kind}${s.audio ? `, com som ${s.audio.length} bytes` : ', sem som'})`)
        consume(s.user)
        track(s.user, 'made')
        ok = true
        const left = remaining(s.user)
        await say(sock, jid,
          `✅ *Pronto!*${typeof num === 'number' ? ` Figurinha *#${num}*` : ''}\nPara guardar: toque e segure na figurinha → *Favoritar* ⭐${s.audio ? '\nPara ouvir: toque nela 🔊' : ''}\n` +
          (typeof num === 'number' ? `Se um dia ela sumir ou ficar sem som, mande *#${num}* aqui.\n\n` : '\n') +
          (left === Infinity ? 'Quer outra? É só mandar outra foto ou vídeo.' : left > 0 ? `Hoje você ainda pode fazer ${left}. É só mandar outra foto ou vídeo.` : `Essas foram as ${DAILY_LIMIT} de hoje. Amanhã tem mais! No site é à vontade: ${SITE}`) +
          '\n\n_feito por Augusto Luiz_')
      } catch (e) {
        log.error?.('falha ao gerar', e?.message)
        await say(sock, jid, '⚠️ Não consegui fazer essa figurinha. Tente com outra foto ou um vídeo mais curto.')
      } finally {
        waiting--
        end(s)
      }
    })
    queue = job.catch(() => {})
    return job
  }

  async function startWithMedia(sock, m, user, jid, media) {
    if (remaining(user) <= 0) {
      await say(sock, jid, `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}`, m)
      return
    }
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
    return begin(sock, s)
  }

  /** Primeira etapa: fundo (foto) ou texto (vídeo, GIF). */
  async function begin(sock, s) {
    s.text = null
    s.audio = null
    if (s.hasBg) return askBg(sock, s)
    return askText(sock, s)
  }

  async function askBg(sock, s) {
    s.media = s.origMedia
    s.stage = 'bg-choice'
    // já disse o que quer ("tira o fundo"): segue sem mostrar a enquete
    if (s.pending?.bg) {
      s.options = [OPT.keepBg, OPT.cutBg]
      s.question = stepTitle(s, 'bg', 'Fundo da foto')
      return resume(sock, s)
    }
    await ask(sock, s, stepTitle(s, 'bg', 'Fundo da foto'), [OPT.keepBg, OPT.cutBg])
  }

  async function askText(sock, s, prefix = '') {
    if (s.pending?.text) {
      applyText(s, s.pending.text)
      delete s.pending.text
      return askSound(sock, s)
    }
    s.stage = 'text-choice'
    s.text = null
    const opts = [OPT.noText, OPT.textBottom, OPT.textTop, OPT.textBoth]
    if (s.hasBg) opts.push(OPT.back)
    await ask(sock, s, prefix + stepTitle(s, 'text', 'Texto na figurinha'), opts)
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
      // busca completa; se não achar, tenta só as primeiras palavras ("lula agora em 2027…" → "lula")
      let found = await searchSounds(q).catch(() => [])
      for (const n of [3, 2, 1]) {
        if (found.length) break
        const shorter = q.split(/\s+/).slice(0, n).join(' ')
        if (shorter !== q) found = await searchSounds(shorter).catch(() => [])
      }
      const top = found[0]
      if (top) {
        try {
          return await previewAndConfirm(sock, s, await loadSound(top), top.title, 'meme')
        } catch {
          /* som não carregou: mostra a lista */
        }
      }
      return soundResults(sock, s, q)
    }
    if (s.audio) return previewAndConfirm(sock, s, s.audio, 'som do vídeo', 'mine')
    s.stage = 'sound-choice'
    const opts = [OPT.noSound, OPT.myAudio, OPT.memeSound, OPT.back]
    if (await videoSound(s)) opts.unshift(OPT.videoSound)
    await ask(sock, s, stepTitle(s, 'sound', 'Som da figurinha'), opts)
  }

  async function askMeme(sock, s) {
    s.stage = 'meme-pick'
    s.audio = null
    await ask(sock, s, 'Escolha um som (você ouve antes)', [...MEME_SOUNDS.map(([l]) => l), OPT.searchSound, OPT.noSound, OPT.back], '')
  }

  async function soundResults(sock, s, q) {
    const items = (await searchSounds(q).catch(() => [])).slice(0, 8)
    if (!items.length) {
      s.stage = 'search-input'
      return say(sock, s.jid, `🔎 Não achei nenhum som com esse nome. Tente outra palavra.${BACK_HINT}`)
    }
    s.candidates = {}
    const labels = items.map((it, i) => {
      const label = `${i + 1}. ${it.title}`.slice(0, 80)
      s.candidates[label] = it
      return label
    })
    s.stage = 'search-pick'
    return ask(sock, s, `Resultados para "${q.slice(0, 30)}"`, [...labels, OPT.searchAgain, OPT.noSound, OPT.back])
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
      return say(sock, jid, r || (s ? '👆 Toque em uma opção da enquete acima (ou mande *cancelar*).' : WELCOME))
    }
    // "gerar" só quando a pessoa pediu com essas palavras (a IA às vezes acrescenta sozinha)
    const wantsGo = /\b(manda|mande|envia|envie|gera|gerar|gere|finaliza|pronto|pode ser|pode mandar|ta bom|tá bom|ficou bom|faz|faça|cria)\b/i.test(text)
    const actions = (res.actions || []).filter((a) => a.type !== 'generate' || wantsGo)
    const real = actions.filter((a) => a.type !== 'answer' && !(a.type === 'cancel' && !s))
    // já viu o menu e continua descrevendo o que quer: em vez de mandar o menu de novo, faz o meme com o que escreveu
    const sawMenu = s && !s.media && ['start-menu', 'meme-idea'].includes(s.stage)
    if (sawMenu && !real.some((a) => ['meme', 'draw', 'cancel'].includes(a.type)) && norm(text).split(/\s+/).length >= 2) {
      if (remaining(user) <= 0) return say(sock, jid, `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}/memes`)
      end(s)
      s = { user, jid, stage: 'starting', pending: {} }
      sessions.set(user, s)
      touch(s)
      for (const a of real) addPending(s, a)
      return memeFromIdea(sock, s, text)
    }
    // pedido vago ("criar do zero"): enquete com as formas de criar
    if (real.some((a) => a.type === 'menu') && !real.some((a) => ['meme', 'draw'].includes(a.type)) && !s) {
      if (s) end(s)
      if (res.reply && !/^bora/i.test(res.reply.trim())) await say(sock, jid, res.reply)
      return startMenu(sock, user, jid)
    }
    if (res.reply && !/^bora!? escolha como/i.test(res.reply.trim())) await say(sock, jid, res.reply)
    if (!real.length) return
    // começa algo novo (meme ou desenho): sessão nova com o resto como pendência
    const first = real.findIndex((a) => a.type === 'meme' || a.type === 'draw')
    if (first >= 0) {
      if (remaining(user) <= 0) return say(sock, jid, `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}/memes`)
      if (s) end(s)
      s = { user, jid, stage: 'starting', pending: {} }
      sessions.set(user, s)
      touch(s)
      for (const a of real.slice(first + 1)) addPending(s, a)
      const a = real[first]
      return a.type === 'meme' ? memeFromIdea(sock, s, a.idea || text) : drawFromIdea(sock, s, a.prompt || text)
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
    await ask(sock, s, title || 'Bora! Escolha como quer criar 👇', [OPT.useMine, OPT.aiMeme, OPT.aiDraw], '(toque em uma opção ou responda com o número)')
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
      if (['text-input', 'audio-input', 'search-input', 'meme-idea', 'draw-idea'].includes(s.stage)) return safeStep(sock, s, fake(s, 'voltar'), null)
      if (s.aiOptions) return askMemeOptions(sock, s)
      return say(sock, s.jid, '👆 Toque em uma opção da enquete acima.')
    }
    if (p.text && s.stage === 'meme-text') {
      applyText(s, p.text)
      delete p.text
      await sendMemePreview(sock, s)
      return askSound(sock, s)
    }
    if (['bg-choice', 'cut-confirm', 'meme-ai-pick', 'meme-text', 'draw-confirm', 'meme-idea', 'draw-idea', 'media-switch'].includes(s.stage)) {
      // ainda não chegou na parte do texto ou do som: só guarda e lembra a etapa
      if (p.text || p.sound || p.videoSound || p.noSound) return say(sock, s.jid, '👍 Anotado! Primeiro, toque em uma opção da enquete acima 👆')
      return
    }
    if (p.text && ['text-choice', 'text-input'].includes(s.stage)) return askText(sock, s)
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

  /** Etapa de texto do meme: sem texto, a sugestão da IA ou escrever o próprio. */
  async function askMemeText(sock, s) {
    s.stage = 'meme-text'
    s.text = null
    const opts = [OPT.noText]
    if (s.suggest) opts.push(`💡 ${[s.suggest.top, s.suggest.bottom].filter(Boolean).join(' / ')}`.slice(0, 95))
    opts.push(OPT.writeMine, OPT.back)
    await ask(sock, s, stepTitle(s, 'text', 'Texto na figurinha'), opts)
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
    const labels = s.aiOptions.map((o, i) => `${i + 1}. ${(o.title || 'Opção ' + (i + 1)).replace(/\s+/g, ' ')}`.slice(0, 70))
    await ask(sock, s, 'Escolha a imagem', [...labels, OPT.moreIdeas, OPT.newIdea])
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
    return ask(sock, s, '👆 Ficou assim. Vamos usar?', [OPT.useDrawing, OPT.drawAgain, OPT.newIdea], '')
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
      await say(sock, jid, `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}/memes`, m)
      return true
    }
    const old = sessions.get(user)
    if (old) end(old)
    const s = { user, jid, stage: meme ? 'meme-idea' : 'draw-idea' }
    sessions.set(user, s)
    touch(s)
    // o que vem depois da palavra-chave é a ideia
    const idea = raw.replace(/^\s*(memes?|desenh\S*|gerar? (uma )?imagem( de)?|criar? (uma )?imagem( de)?)\s*(de|do|da|dos|das|sobre|com|:)?\s*/i, '').trim()
    if (idea.length >= 3) return meme ? memeFromIdea(sock, s, idea).then(() => true) : drawFromIdea(sock, s, idea).then(() => true)
    await say(sock, jid, meme
      ? `😂 Descreva a situação do meme\n_Ex.: quando o pix cai e eu já gasto tudo_${BACK_HINT}`
      : `🎨 Descreva a imagem\n_Ex.: um gato de óculos escuros tomando café_${BACK_HINT}`)
    return true
  }

  const AUDIO_ASK = `🎤 *Mande o áudio*\n\n• Grave segurando o microfone\n• Ou envie um vídeo (uso o som dele)\n\n⏱️ Até ${STICKER_AUDIO_MAX} segundos${BACK_HINT}`
  const isBack = (m) => norm(textOf(m)) === 'voltar'

  const POLL_STAGES = ['meme-text', 'start-menu', 'meme-ai-pick', 'draw-confirm', 'bg-choice', 'cut-confirm', 'text-choice', 'sound-choice', 'sound-confirm', 'meme-pick', 'search-pick', 'media-switch']

  async function step(sock, s, m, vote) {
    touch(s)
    const jid = s.jid
    const a = answerFrom(s, m, vote)
    // escreveu em vez de tocar na enquete (pergunta, dúvida): a IA ajuda e lembra a etapa
    const typed = !vote && textOf(m).trim()
    const aiStage = () => `${(s.question || '').replace(/\n/g, ' ')} (enquete com: ${(s.options || []).join(' | ')})`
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
        if (!last || remaining(s.user) <= 0) {
          end(s)
          return say(sock, jid, remaining(s.user) <= 0 ? `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}` : '⏰ Essa já expirou. Mande a foto ou vídeo de novo.')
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
          return say(sock, jid, `🚫 Suas ${DAILY_LIMIT} figurinhas de hoje acabaram. Amanhã tem mais!\nNo site é à vontade: ${SITE}/memes`)
        }
        s.fromMenu = true
        if (a === OPT.aiMeme) {
          s.stage = 'meme-idea'
          return say(sock, jid, `😂 Descreva a situação do meme\n_Ex.: quando o pix cai e eu já gasto tudo_${BACK_HINT}`)
        }
        s.stage = 'draw-idea'
        return say(sock, jid, `🎨 Descreva a imagem\n_Ex.: um gato de óculos escuros tomando café_${BACK_HINT}`)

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
        return askMemeText(sock, s)
      }

      case 'meme-text': {
        if (!a) return
        if (a === OPT.back) return askMemeOptions(sock, s)
        if (a === OPT.writeMine) return askText(sock, s)
        if (a !== OPT.noText && s.suggest) {
          applyText(s, s.suggest)
          await sendMemePreview(sock, s)
        }
        return askSound(sock, s)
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
        if (a === OPT.drawAgain) return drawFromIdea(sock, s, s.idea)
        if (a === OPT.newIdea) {
          s.stage = 'draw-idea'
          return say(sock, jid, `🎨 Descreva a imagem\n_Ex.: um gato de óculos escuros tomando café_${BACK_HINT}`)
        }
        s.steps = null
        return begin(sock, s)

      case 'bg-choice': {
        if (!a) return
        if (a !== OPT.cutBg) return askText(sock, s)
        s.stage = 'cutting'
        await say(sock, jid, '✂️ Tirando o fundo… (uns segundos)')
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
        return ask(sock, s, '👆 Ficou assim. Está bom?', [OPT.cutOk, OPT.cutUndo, OPT.back], '')
      }

      case 'cut-confirm':
        if (!a) return
        if (a === OPT.back) return askBg(sock, s)
        if (a === OPT.cutUndo) s.media = s.origMedia
        return askText(sock, s)

      case 'text-choice':
        if (!a) return
        if (a === OPT.back) return askBg(sock, s)
        if (a === OPT.noText) return askSound(sock, s)
        s.textPosition = a === OPT.textTop ? 'top' : a === OPT.textBoth ? 'both' : 'bottom'
        s.stage = 'text-input'
        s.topLine = null
        return say(sock, jid, s.textPosition === 'both'
          ? `✍️ Digite o texto de *cima* e envie${BACK_HINT}`
          : `✍️ Digite o texto e envie (até 40 letras)${BACK_HINT}`)

      case 'text-input': {
        if (vote) return
        if (isBack(m)) {
          // na linha de baixo, voltar refaz a de cima
          if (s.textPosition === 'both' && s.topLine) {
            s.topLine = null
            return say(sock, jid, `✍️ Digite o texto de *cima* e envie${BACK_HINT}`)
          }
          return askText(sock, s)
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
            return say(sock, jid, `✍️ Agora digite o texto de *baixo* e envie${BACK_HINT}`)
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
        if (a === OPT.back) return s.aiOptions ? askMemeText(sock, s) : askText(sock, s)
        if (a === OPT.noSound) return generate(sock, s)
        if (a === OPT.videoSound && (await videoSound(s))) return previewAndConfirm(sock, s, s.videoAudio, 'som do vídeo', 'mine')
        if (a === OPT.myAudio) {
          s.stage = 'audio-input'
          return say(sock, jid, AUDIO_ASK)
        }
        return askMeme(sock, s)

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
            await say(sock, jid, '⚠️ Esse vídeo não tem som. Continuando com a anterior: responda a pergunta de cima.')
            return
          }
          // já estava na parte do som: mostra a prévia agora; senão guarda e usa quando chegar lá
          if (['sound-choice', 'audio-input', 'sound-confirm', 'meme-pick', 'search-input', 'search-pick'].includes(s.stage)) {
            return previewAndConfirm(sock, s, ogg, 'som do vídeo', 'mine')
          }
          s.audio = ogg
          return say(sock, jid, '🔊 Guardei o som desse vídeo para a figurinha. Agora responda a pergunta de cima.')
        }
        return say(sock, jid, '↩️ Beleza, continuando. Responda a pergunta de cima.')
      }

      case 'sound-confirm':
        if (!a) return
        if (a === OPT.ok) return generate(sock, s)
        if (a === OPT.noSound) {
          s.audio = null
          return generate(sock, s)
        }
        if (a === OPT.back) {
          s.audio = null
          return askSound(sock, s)
        }
        if (a === OPT.otherAudio) {
          s.audio = null
          s.stage = 'audio-input'
          return say(sock, jid, AUDIO_ASK)
        }
        return askMeme(sock, s)

      case 'meme-pick':
      case 'search-pick': {
        if (!a) return
        if (a === OPT.back) return s.stage === 'search-pick' ? askMeme(sock, s) : askSound(sock, s)
        if (a === OPT.searchSound || a === OPT.searchAgain) {
          s.stage = 'search-input'
          return say(sock, jid, `🔎 Digite o nome do som\n_Ex.: faustão errou, tome, uepa_${BACK_HINT}`)
        }
        if (a === OPT.noSound) {
          s.audio = null
          return generate(sock, s)
        }
        const item = s.stage === 'meme-pick'
          ? (await searchSounds(MEME_SOUNDS.find(([label]) => label === a)?.[1] || a))[0]
          : s.candidates?.[a]
        if (!item) return say(sock, jid, '⚠️ Não achei esse som agora. Escolha outro.')
        try {
          return previewAndConfirm(sock, s, await loadSound(item), item.title, 'meme')
        } catch {
          return say(sock, jid, '⚠️ Esse som não carregou. Escolha outro.')
        }
      }

      case 'search-input': {
        if (vote) return
        if (isBack(m)) return askMeme(sock, s)
        const q = textOf(m).trim()
        if (!q) return
        return soundResults(sock, s, q)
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


  const WELCOME = `Oi! Eu sou o robô do Zapfig 🤖\n\n📷 Mande uma *foto, vídeo ou GIF*\n😂 Ou escreva *meme* + o que quer\n     _ex.: meme do chaves_\n🎨 Ou escreva *desenhe* + a ideia\n     _ex.: desenhe um gato de óculos_\n\nDá pra colocar texto e som 🔊 São ${DAILY_LIMIT} por dia.\nNo site é à vontade: ${SITE}\n\n_feito por Augusto Luiz_`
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
      text = `🔊 Para fazer figurinha *com som*, me mande uma foto, vídeo ou GIF e escolha o som na etapa 🔊.\n\n😂 Ou escreva *meme* e a situação (ex.: _meme quando o pix cai_) que a IA monta o meme.`
    } else if (has(t, ['animada', 'gif', 'mexe'])) {
      text = '🎞️ Me mande um vídeo ou GIF que eu transformo em figurinha animada.'
    } else if (has(t, ['lista', 'galeria', 'todas', 'catalogo', 'pacote'])) {
      text = `😂 *Memes com IA*\n• Escreva *meme* e a situação (ex.: _meme segunda-feira_)\n• Ou *desenhe* e a cena (ex.: _desenhe um gato tomando café_)\n\nNo site tem também os memes famosos: ${SITE}/memes`
    } else if (has(t, ['limite', 'quantas', 'restam', 'sobrou'])) {
      text = `${quota}\nNo site é à vontade: ${SITE}/criar`
    } else if (has(t, ['site', 'link'])) {
      text = `🌐 ${SITE}\n\nCriar: ${SITE}/criar\nMemes com IA: ${SITE}/memes`
    } else if (has(t, ['obrigad', 'valeu', 'vlw', 'top', 'show', 'kkk', 'haha'])) {
      text = 'Tamo junto! 😄 Quando quiser outra, é só mandar uma foto, vídeo ou GIF.'
    }
    if (!text) {
      text = WELCOME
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
          await say(sock, jid, '😕 Não entendi. Responda com o *número* da opção (1, 2, 3).')
          return true
        }
        if (!vote.deselect && vote.pollId !== s.pollId) {
          await say(sock, jid, '👇 Use a última enquete que eu mandei.')
          return true
        }
        await safeStep(sock, s, m, vote)
      } else if (!s && !vote.deselect) {
        log.log?.(`voto sem conversa ativa de ${user}`)
        await say(sock, jid, '⏰ Essa conversa expirou. Mande a foto ou vídeo de novo.')
      }
      return true
    }
    // "quer fazer outra?" não prende a pessoa: qualquer outra coisa segue como mensagem nova
    if (s && s.stage === 'after' && !answerFrom(s, m, null)) {
      end(s)
      s = null
    }
    const c = unwrap(m.message)
    if (c.reactionMessage || c.protocolMessage || c.pollUpdateMessage) return true // ignora reações e avisos do sistema
    const media = mediaOf(m)
    if (media) {
      if (s && ['generating', 'cutting', 'downloading'].includes(s.stage)) {
        await say(sock, jid, '⏳ Espera eu terminar a figurinha anterior e manda essa de novo.', m)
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
      if (s && s.stage !== 'media-switch') {
        touch(s)
        s.before = { stage: s.stage, options: s.options, pollId: s.pollId }
        s.pending = { m, media }
        s.stage = 'media-switch'
        const opts = media.type === 'video' ? [OPT.useNew, OPT.useNewSound, OPT.keepOld] : [OPT.useNew, OPT.keepOld]
        await ask(sock, s, 'Você mandou outra mídia. O que eu faço?', opts, '')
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
    if (s && fresh && !['text-input', 'search-input', 'meme-idea', 'draw-idea', 'generating', 'cutting', 'downloading'].includes(s.stage)) {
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

  return { onMessage }
}

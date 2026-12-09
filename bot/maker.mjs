// Gera a figurinha no servidor com ffmpeg: imagem, GIF ou vídeo → WebP 512×512
// (estática até 100 KB, animada até 500 KB), com texto opcional; áudio → OGG Opus mono.
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FONT = fileURLToPath(new URL('./assets/Anton.ttf', import.meta.url))
// animadas: até 10 s (o máximo da figurinha do WhatsApp, igual ao som), cabendo em 500 KB e fluidas (12–15 quadros/s);
// vídeo pesado fica mais curto (mínimo 7 s) em vez de travado
const MAX_SECONDS = Number(process.env.STICKER_VIDEO_MAX || 10)

/** Duração do arquivo (s), ou 0 se não der para ler. */
function mediaSeconds(file) {
  return new Promise((resolve) => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.on('close', () => resolve(Number(out.trim()) || 0))
    p.on('error', () => resolve(0))
  })
}

function ffmpeg(args, timeoutMs = 120_000) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args])
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs)
    p.on('close', (code) => {
      clearTimeout(t)
      code === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || `ffmpeg saiu com ${code}`))
    })
  })
}

async function withTmp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'zapfig-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Filtro de texto estilo meme (branco com contorno preto): em cima, embaixo ou os dois ("cima\nbaixo"). */
async function textFilter(dir, text, position) {
  if (!text) return ''
  if (position === 'both') {
    const [top, ...rest] = text.split(/\r?\n/)
    const bottom = rest.join(' ')
    return (await oneText(dir, top, 'top', 'texto1.txt')) + (await oneText(dir, bottom, 'bottom', 'texto2.txt'))
  }
  return oneText(dir, text, position, 'texto.txt')
}

async function oneText(dir, text, position, name) {
  const clean = (text || '').toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!clean) return ''
  const file = join(dir, name)
  await writeFile(file, clean)
  const size = Math.max(34, Math.min(84, Math.floor(880 / Math.max(clean.length, 6))))
  const y = position === 'top' ? '22' : 'h-text_h-26'
  return `,drawtext=fontfile='${FONT}':textfile='${file}':fontsize=${size}:fontcolor=white:borderw=${Math.max(4, Math.round(size / 9))}:bordercolor=black:x=(w-text_w)/2:y=${y}`
}

/**
 * @param {{ data: Buffer, kind: 'image'|'video'|'gif', ext: string, text?: string, textPosition?: 'top'|'bottom' }} o
 * @returns {Promise<{ webp: Buffer, kind: 'static'|'animated' }>}
 */
export async function makeSticker(o) {
  return withTmp(async (dir) => {
    const input = join(dir, `entrada.${o.ext || 'bin'}`)
    const output = join(dir, 'figurinha.webp')
    await writeFile(input, o.data)
    const text = await textFilter(dir, o.text, o.textPosition)
    // imagem e GIF: inteiros com fundo transparente; vídeo: recorte quadrado no centro
    const fit = 'scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000'
    const crop = 'scale=512:512:force_original_aspect_ratio=increase:flags=lanczos,crop=512:512,format=rgba'

    if (o.kind === 'image') {
      for (const q of [92, 85, 78, 70, 60, 50, 40, 30, 20]) {
        await ffmpeg(['-i', input, '-vf', `${fit}${text}`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q), '-lossless', '0', '-compression_level', '6', output])
        if ((await stat(output)).size <= 100 * 1024) break
      }
      return { webp: await readFile(output), kind: 'static' }
    }

    const base = o.kind === 'video' ? crop : fit
    // fluidez primeiro: fica em 15 ou 12 quadros/s e baixa a qualidade; se ainda passar de 490 KB,
    // encurta o vídeo (até 7 s, ele repete); só em último caso baixa os quadros/s
    const LIMIT = 490 * 1024
    const enc = async (fps, q, secs, out = output, level = 6) => {
      await ffmpeg(['-t', String(secs), '-i', input, '-vf', `fps=${fps},${base}${text}`, '-an', '-c:v', 'libwebp', '-loop', '0',
        '-quality', String(q), '-compression_level', String(level), '-t', String(secs), out], 300_000)
      return (await stat(out)).size
    }
    // degraus e o tamanho de cada um em relação ao primeiro (medido em vídeos reais)
    const steps = [[15, 65, 1], [15, 45, 0.84], [15, 32, 0.72], [12, 40, 0.62], [12, 30, 0.55], [12, 22, 0.5]]
    let secs = MAX_SECONDS
    // amostra rápida dos 2 primeiros segundos para escolher o degrau sem codificar tudo várias vezes
    const sample = await enc(15, 65, 2, join(dir, 'amostra.webp'), 2)
    const dur = await mediaSeconds(input)
    const guess = (sample / 2) * Math.min(secs, dur || secs) * 0.92
    let i = steps.findIndex(([, , k]) => guess * k <= LIMIT * 0.97)
    if (i < 0) i = steps.length - 1
    let size = await enc(steps[i][0], steps[i][1], secs)
    while (size > LIMIT && ++i < steps.length) size = await enc(steps[i][0], steps[i][1], secs)
    for (let k = 0; k < 2 && size > LIMIT && secs > 7; k++) {
      secs = Math.max(7, Math.floor(secs * (LIMIT / size) * 0.95 * 10) / 10)
      size = await enc(12, 22, secs)
    }
    for (const [fps, q] of [[10, 20], [8, 15], [6, 10], [4, 5]]) {
      if (size <= LIMIT) break
      size = await enc(fps, q, secs)
    }
    return { webp: await readFile(output), kind: 'animated' }
  })
}

/** Qualquer áudio (gravação do WhatsApp, arquivo, mp3 de meme) → OGG Opus mono 48 kHz, até 10 s.
 *  Sem as etiquetas do arquivo de origem: as do MP4 do TikTok (vendor_id com bytes nulos) deixam a figurinha muda no celular. */
// duração máxima do som da figurinha (segundos)
export const STICKER_AUDIO_MAX = Number(process.env.STICKER_AUDIO_MAX || 10)

export async function toStickerAudio(data, ext = 'bin', maxSeconds = 10) {
  return withTmp(async (dir) => {
    const input = join(dir, `audio.${ext}`)
    const output = join(dir, 'som.ogg')
    await writeFile(input, data)
    await ffmpeg(['-t', String(maxSeconds), '-i', input, '-vn', '-map_metadata', '-1', '-af', `afade=t=out:st=${maxSeconds - 0.3}:d=0.3`, '-ac', '1', '-ar', '48000',
      '-c:a', 'libopus', '-b:a', '32k', '-vbr', 'constrained', output])
    const out = await readFile(output)
    if (out.length < 1200) throw new Error('áudio vazio')
    return out
  })
}

/**
 * Mesma faixa de áudio, arquivo diferente: troca só a etiqueta interna do OGG.
 * O WhatsApp identifica o arquivo pelo conteúdo; mandar duas vezes o mesmo arquivo
 * (prévia e depois a figurinha, ou o mesmo som escolhido de novo) faz o celular
 * mostrar "áudio não está mais disponível".
 */
export async function uniqueOgg(data) {
  return withTmp(async (dir) => {
    const input = join(dir, 'in.ogg')
    const output = join(dir, 'out.ogg')
    await writeFile(input, data)
    await ffmpeg(['-i', input, '-map_metadata', '-1', '-c', 'copy', '-metadata', `comment=zapfig-${Date.now()}-${Math.random().toString(36).slice(2)}`, output])
    return readFile(output)
  })
}

/** Áudio de voz → MP3 16 kHz mono (até 60 s), o formato leve que a transcrição usa. */
export async function toSpeechMp3(data, ext = 'ogg', maxSeconds = 60) {
  return withTmp(async (dir) => {
    const input = join(dir, `voz.${ext}`)
    const output = join(dir, 'voz.mp3')
    await writeFile(input, data)
    await ffmpeg(['-t', String(maxSeconds), '-i', input, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '32k', output], 60_000)
    return readFile(output)
  })
}

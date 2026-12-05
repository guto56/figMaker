// TikTok pelo yt-dlp (no próprio servidor): o site acha os links (Google) e aqui baixamos
// o vídeo, o áudio ou só os dados (miniatura, título). O yt-dlp é baixado sozinho na 1ª vez
// e atualizado a cada início, porque o TikTok muda e versões velhas param de funcionar.
import { execFile } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { arch, homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LOCAL = fileURLToPath(new URL('./bin/yt-dlp', import.meta.url))
const candidates = () => [process.env.YTDLP, LOCAL, join(homedir(), 'bin/yt-dlp')].filter(Boolean)
const bin = () => candidates().find((p) => existsSync(p))
export const tiktokReady = () => !!bin()

function run(args, timeout = 60_000) {
  return new Promise((resolve, reject) => {
    execFile(bin(), ['--no-warnings', '--no-playlist', '--no-cache-dir', ...args], { timeout, maxBuffer: 20 * 1024 * 1024 }, (e, out, err) => {
      if (e) reject(new Error(String(err || e.message).trim().split('\n').pop().slice(0, 200)))
      else resolve(out)
    })
  })
}

const hasPython = () => new Promise((resolve) => execFile('python3', ['--version'], { timeout: 10_000 }, (e) => resolve(!e)))

/**
 * Garante o yt-dlp: baixa se não tiver, atualiza se tiver. Com Python no servidor usa a versão
 * em Python (abre em ~1 s); a versão "arquivo único" se descompacta a cada uso e demora bem mais.
 */
export async function setupTiktok() {
  try {
    if (!existsSync(LOCAL) && process.platform === 'linux' && (await hasPython() || !bin())) {
      const name = (await hasPython()) ? 'yt-dlp' : arch() === 'arm64' ? 'yt-dlp_linux_aarch64' : arch() === 'x64' ? 'yt-dlp_linux' : null
      if (!name) return
      const r = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${name}`, { signal: AbortSignal.timeout(300_000) })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      mkdirSync(join(LOCAL, '..'), { recursive: true })
      writeFileSync(LOCAL + '.part', Buffer.from(await r.arrayBuffer()))
      chmodSync(LOCAL + '.part', 0o755)
      renameSync(LOCAL + '.part', LOCAL)
    } else {
      await run(['-U'], 120_000).catch(() => {})
    }
    console.log('yt-dlp', (await run(['--version'])).trim())
  } catch (e) {
    rmSync(LOCAL + '.part', { force: true })
    console.error('yt-dlp indisponível:', e?.message || e)
  }
}

const isTiktok = (u) => /^https:\/\/(www\.)?tiktok\.com\/@[^/]+\/video\/\d+$/.test(u)

/** Dados de cada vídeo (em paralelo): miniatura, título, duração. Os que falharem ficam de fora. */
export async function tiktokInfo(links) {
  const out = await Promise.all(links.filter(isTiktok).map((u) => run(['-j', '--skip-download', u], 40_000).then((j) => {
    const d = JSON.parse(j)
    return { page: u, thumb: d.thumbnail || '', title: String(d.title || d.description || '').replace(/#\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80), duration: Number(d.duration || 0), track: d.track || '' }
  }).catch((e) => {
    console.error('tiktok info:', u, e?.message)
    return null
  })))
  return out.filter(Boolean)
}

/** Baixa o vídeo (com som) ou só o áudio. @returns {Promise<{ data: Buffer, ext: string }>} */
export async function tiktokDownload(link, kind = 'video') {
  if (!isTiktok(link)) throw new Error('link inválido')
  const dir = await mkdtemp(join(tmpdir(), 'tt-'))
  try {
    const fmt = kind === 'audio' ? 'bestaudio/best' : 'best[ext=mp4][vcodec^=h264]/best[ext=mp4]/best'
    await run(['-f', fmt, '--max-filesize', '25M', '-o', join(dir, 'm.%(ext)s'), link], 90_000)
    const f = readdirSync(dir).find((n) => n.startsWith('m.') && !n.endsWith('.part'))
    if (!f) throw new Error('não baixou')
    return { data: readFileSync(join(dir, f)), ext: f.split('.').pop() }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

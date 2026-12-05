// Tirar o fundo da foto: modelo de segmentação rodando no próprio servidor (onnxruntime).
// Ordem de preferência (o primeiro que existir em ./models): BG_MODEL do .env, BiRefNet (melhor, ~15 s
// em 2 núcleos), isnet, silueta e u2netp (antigos, leves). O BiRefNet é baixado sozinho na 1ª vez (warmCutout).
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, totalmem } from 'node:os'
import { fileURLToPath } from 'node:url'
import ort from 'onnxruntime-node'
import sharp from 'sharp'

sharp.cache(false)
sharp.concurrency(1)

const IMAGENET = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] }
// size: lado da entrada do modelo · norm: normalização · sigmoid: saída em logits
const MODELS = {
  'BiRefNet-general-bb_swin_v1_tiny-epoch_232': { size: 1024, ...IMAGENET, sigmoid: true },
  'isnet-general-use': { size: 1024, mean: [0.5, 0.5, 0.5], std: [1, 1, 1] },
  silueta: { size: 320, ...IMAGENET },
  u2netp: { size: 320, ...IMAGENET },
}
const BEST = 'BiRefNet-general-bb_swin_v1_tiny-epoch_232'
const MODEL_URL = (name) => `https://github.com/danielgatis/rembg/releases/download/v0.0.0/${name}.onnx`
const modelPath = (name) => fileURLToPath(new URL(`./models/${name}.onnx`, import.meta.url))
// o BiRefNet usa ~1 GB de memória: só em máquina com 3 GB ou mais
const BIG_OK = totalmem() >= 3e9
const pickModel = () => [process.env.BG_MODEL, ...Object.keys(MODELS).filter((n) => BIG_OK || MODELS[n].size <= 320)].filter(Boolean).find((n) => existsSync(modelPath(n))) || 'silueta'
let MODEL_NAME = pickModel()
let MODEL_PATH = modelPath(MODEL_NAME)
let CFG = MODELS[MODEL_NAME] || MODELS.silueta
const THREADS = Math.max(1, Math.min(4, Number(process.env.BG_THREADS) || availableParallelism()))

let session = null
export const cutoutAvailable = () => existsSync(MODEL_PATH)
export const cutoutModel = () => MODEL_NAME

async function getSession() {
  if (session && session.path !== MODEL_PATH) session = null
  session ??= await ort.InferenceSession.create(MODEL_PATH, { intraOpNumThreads: THREADS, interOpNumThreads: 1, graphOptimizationLevel: 'all', enableCpuMemArena: false }).then((x) => Object.assign(x, { path: MODEL_PATH, cfg: CFG }))
  return session
}

/** Carrega o modelo antes do primeiro pedido (o BiRefNet leva alguns segundos para abrir). */
export async function warmCutout() {
  // o melhor modelo não vem no git (220 MB): baixa uma vez e passa a usar
  if (BIG_OK && !process.env.BG_MODEL && MODEL_NAME !== BEST && !existsSync(modelPath(BEST))) {
    const part = modelPath(BEST) + '.part'
    try {
      console.log('baixando o modelo de recorte', BEST, '…')
      const r = await fetch(MODEL_URL(BEST), { signal: AbortSignal.timeout(600_000) })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const buf = Buffer.from(await r.arrayBuffer())
      if (buf.length < 100e6) throw new Error(`arquivo pequeno demais (${buf.length})`)
      writeFileSync(part, buf)
      renameSync(part, modelPath(BEST))
      MODEL_NAME = pickModel()
      MODEL_PATH = modelPath(MODEL_NAME)
      CFG = MODELS[MODEL_NAME] || MODELS.silueta
      session = null
    } catch (e) {
      rmSync(part, { force: true })
      console.error('modelo de recorte não baixou:', e?.message || e)
    }
  }
  if (!cutoutAvailable()) return
  try {
    await getSession()
    console.log('recorte de fundo:', MODEL_NAME)
  } catch (e) {
    console.error('modelo de recorte:', e?.message || e)
  }
}

/**
 * Tira o fundo e põe um contorno branco de figurinha.
 * @returns {Promise<Buffer>} PNG com transparência
 */
export async function removeBackground(input, outline = 10) {
  // foto em RGB de 3 canais, girada certo e reduzida (até 1024 px): menos memória na máquina pequena
  const { data: rgb, info } = await sharp(input, { failOn: 'none', limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const W = info.width
  const H = info.height
  const ch = info.channels

  // 1) entrada do modelo: SIZE×SIZE, RGB normalizado
  const s = await getSession()
  const cfg = s.cfg
  const SIZE = cfg.size
  const small = await sharp(rgb, { raw: { width: W, height: H, channels: ch } }).resize(SIZE, SIZE, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer()
  let max = 1
  for (const v of small) if (v > max) max = v
  const plane = SIZE * SIZE
  const tensor = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) tensor[c * plane + i] = (small[i * ch + Math.min(c, ch - 1)] / max - cfg.mean[c]) / cfg.std[c]

  // 2) máscara prevista (primeira saída), normalizada para 0..255
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, SIZE, SIZE]) })
  const pred = out[s.outputNames[0]].data.slice(0, plane)
  if (cfg.sigmoid) for (let i = 0; i < plane; i++) pred[i] = 1 / (1 + Math.exp(-pred[i]))
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < plane; i++) {
    if (pred[i] < lo) lo = pred[i]
    if (pred[i] > hi) hi = pred[i]
  }
  const m8 = Buffer.alloc(plane)
  for (let i = 0; i < plane; i++) m8[i] = Math.round(((pred[i] - lo) / (hi - lo || 1)) * 255)
  const { data: mask, info: mi } = await sharp(m8, { raw: { width: SIZE, height: SIZE, channels: 1 } })
    .resize(W, H, { fit: 'fill', kernel: 'cubic' })
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true })

  // 3) aplica a máscara como transparência e corta as bordas vazias
  const rgba = Buffer.alloc(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = rgb[i * ch + Math.min(c, ch - 1)]
    rgba[i * 4 + 3] = mask[i * mi.channels]
  }
  let cut = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
  cut = await sharp(cut).trim({ threshold: 10 }).png().toBuffer().catch(() => cut)

  // 4) contorno branco: margem transparente + silhueta "engordada" pintada de branco por baixo
  const meta = await sharp(cut).metadata()
  const pad = outline * 2
  const padded = await sharp(cut).extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  const PW = meta.width + pad * 2
  const PH = meta.height + pad * 2
  const { data: alpha, info: ai } = await sharp(padded)
    .extractChannel('alpha')
    .blur(Math.max(1, outline / 2))
    .threshold(8)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const white = Buffer.alloc(PW * PH * 4, 255)
  for (let i = 0; i < PW * PH; i++) white[i * 4 + 3] = alpha[i * ai.channels]
  return sharp(white, { raw: { width: PW, height: PH, channels: 4 } }).composite([{ input: padded }]).png().toBuffer()
}

// Figurinhas numeradas (Zapfig #230, #231…): cada figurinha entregue ganha um número e fica guardada
// por 60 dias. Se o som sumir no celular, a pessoa manda "#230" e recebe o mesmo arquivo de novo.
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = 'data/figs'
const SEQ = 'data/fig-seq.json'
const FIRST = 230
const KEEP_MS = 60 * 24 * 3600 * 1000
mkdirSync(DIR, { recursive: true })

let next = FIRST
try {
  next = Math.max(FIRST, Number(JSON.parse(readFileSync(SEQ, 'utf8')).next) || FIRST)
} catch {
  /* primeira vez */
}

/** Reserva o próximo número. */
/** Último número de figurinha usado. */
export const lastNumber = () => next - 1
export function nextNumber() {
  const n = next++
  writeFileSync(SEQ, JSON.stringify({ next }))
  return n
}

/** Guarda a figurinha já entregue (com o número no arquivo). */
export function storeFig(n, { jid, alt, kind, webp, ogg }) {
  try {
    writeFileSync(join(DIR, `${n}.webp`), webp)
    if (ogg) writeFileSync(join(DIR, `${n}.ogg`), ogg)
    writeFileSync(join(DIR, `${n}.json`), JSON.stringify({ jid, alt: alt || '', kind, sound: !!ogg, at: Date.now() }))
  } catch (e) {
    console.error('não guardei a figurinha', n, e?.message)
  }
}

const digits = (j) => String(j || '').split('@')[0].split(':')[0]

/** Devolve a figurinha #n se for de quem pediu (pelo número ou pelo identificador do WhatsApp). */
export function loadFig(n, ...who) {
  try {
    const meta = JSON.parse(readFileSync(join(DIR, `${n}.json`), 'utf8'))
    if (Date.now() - meta.at > KEEP_MS) return null
    const mine = new Set([meta.jid, meta.alt].filter(Boolean).map(digits))
    if (!who.filter(Boolean).some((w) => mine.has(digits(w)))) return null
    const webp = readFileSync(join(DIR, `${n}.webp`))
    const ogg = meta.sound ? readFileSync(join(DIR, `${n}.ogg`)) : null
    return { kind: meta.kind, webp, ogg }
  } catch {
    return null
  }
}

/** Apaga as guardadas há mais de 60 dias. */
export function cleanFigs() {
  try {
    for (const f of readdirSync(DIR)) {
      const p = join(DIR, f)
      if (Date.now() - statSync(p).mtimeMs > KEEP_MS) rmSync(p, { force: true })
    }
  } catch {
    /* nada */
  }
}

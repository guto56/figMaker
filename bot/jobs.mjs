// Figurinhas em andamento guardadas no disco: se o robô cair ou for atualizado no meio,
// ao voltar ele termina e manda (ou avisa a pessoa para mandar de novo).
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = 'data/jobs'
const RESTART = 'data/restart.json'
const MAX_AGE = 30 * 60_000 // mais velho que isso: só avisa
const DROP_AGE = 6 * 3600_000 // mais velho que isso: descarta sem avisar

let seq = 0
const newId = () => `${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6)}`

/** Guarda um trabalho: meta (JSON) e arquivos (Buffer). Devolve o id, ou '' se não deu para gravar. */
export function saveJob(meta, files = {}) {
  try {
    mkdirSync(DIR, { recursive: true })
    const id = newId()
    const names = {}
    for (const [k, buf] of Object.entries(files)) {
      if (!buf) continue
      writeFileSync(join(DIR, `${id}.${k}`), buf)
      names[k] = `${id}.${k}`
    }
    writeFileSync(join(DIR, `${id}.json`), JSON.stringify({ ...meta, id, at: Date.now(), files: names }))
    return id
  } catch {
    return ''
  }
}

export function doneJob(id) {
  if (!id) return
  try {
    for (const f of readdirSync(DIR)) if (f.startsWith(`${id}.`)) rmSync(join(DIR, f), { force: true })
  } catch {
    /* já foi */
  }
}

/** Trabalhos que ficaram pela metade (mais antigos primeiro), com os arquivos carregados. */
export function pendingJobs() {
  let list = []
  try {
    list = readdirSync(DIR).filter((f) => f.endsWith('.json'))
  } catch {
    return []
  }
  const out = []
  for (const f of list) {
    try {
      const meta = JSON.parse(readFileSync(join(DIR, f), 'utf8'))
      const age = Date.now() - Number(meta.at || 0)
      if (!(age < DROP_AGE)) {
        doneJob(meta.id)
        continue
      }
      const data = {}
      for (const [k, name] of Object.entries(meta.files || {})) data[k] = readFileSync(join(DIR, name))
      out.push({ ...meta, data, fresh: age < MAX_AGE })
    } catch {
      rmSync(join(DIR, f), { force: true })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** Antes de reiniciar por atualização: deixa anotado o motivo. */
export function markRestart(reason) {
  try {
    mkdirSync('data', { recursive: true })
    writeFileSync(RESTART, JSON.stringify({ reason, at: Date.now() }))
  } catch {
    /* sem disco */
  }
}

/** Por que o robô reiniciou: 'update' (atualização nos últimos 15 min) ou 'down' (caiu). Lê uma vez. */
let why = null
export function restartReason() {
  if (why) return why
  try {
    const r = JSON.parse(readFileSync(RESTART, 'utf8'))
    why = r.reason === 'update' && Date.now() - r.at < 15 * 60_000 ? 'update' : 'down'
  } catch {
    why = 'down'
  }
  rmSync(RESTART, { force: true })
  return why
}

/** Texto do motivo para a pessoa. */
export const reasonText = () => (restartReason() === 'update' ? 'eu estava sendo atualizado' : 'eu fiquei fora do ar por um instante')

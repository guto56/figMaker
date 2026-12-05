import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ad } from '../components/Ad'
import { ADS } from '../lib/ads'
import { aiImage, aiMeme, searchImages, searchMedia, type AiMeme, type MediaItem, type WebImage } from '../lib/api'
import { drawText } from '../lib/compose'

type Tab = 'ia' | 'web' | 'famosos' | 'imagem'
const TABS: Array<[Tab, string, string]> = [
  ['ia', '✨ Criar com IA', 'Conte a situação e a IA escolhe o meme e escreve o texto.'],
  ['web', '🌐 Buscar na internet', 'Busque qualquer imagem, como no Google, e coloque o seu texto.'],
  ['famosos', '🔎 Memes famosos', 'Escolha um meme conhecido e escreva (ou peça) o texto.'],
  ['imagem', '🎨 Gerar imagem', 'Descreva uma cena e a IA desenha a imagem do seu meme.'],
]
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const S = 512

/** Usa a imagem original; se o site dela bloquear, usa a reserva (miniatura). */
function useBestSrc(src: string, fallback?: string) {
  const [best, setBest] = useState(fallback ? '' : src)
  useEffect(() => {
    if (!fallback) return setBest(src)
    setBest('')
    let ok = true
    fetch(src).then((r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? src : fallback)).catch(() => fallback).then((u) => ok && setBest(u))
    return () => { ok = false }
  }, [src, fallback])
  return best
}

/** Prévia do meme (imagem inteira + texto de cima e de baixo), igual à figurinha. */
function MemePreview({ src, top, bottom }: { src: string; top: string; bottom: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    const i = new Image()
    i.onload = () => setImg(i)
    i.src = src
  }, [src])
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = S
    c.height = S
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, S, S)
    if (img) {
      const k = Math.min(S / img.width, S / img.height)
      const w = img.width * k
      const h = img.height * k
      ctx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h)
    }
    drawText(ctx, { top, bottom, size: 64, color: '#ffffff' })
  }, [img, top, bottom])
  return <canvas ref={ref} className="aspect-square w-full rounded-xl bg-[repeating-conic-gradient(#e4e4e0_0_25%,#f4f4f1_0_50%)] bg-[length:20px_20px]" aria-label="Prévia do meme" />
}

/** Leva a imagem e o texto para o editor (Criar), onde entram som e envio pelo WhatsApp. */
function useToMaker() {
  const nav = useNavigate()
  return async (src: string, top: string, bottom: string, name: string) => {
    const blob = await (await fetch(src)).blob()
    const dataUrl = await new Promise<string>((res) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.readAsDataURL(blob)
    })
    try {
      sessionStorage.setItem('zapfig:meme', JSON.stringify({ dataUrl, top, bottom, name: name.slice(0, 40) }))
    } catch {
      /* sem armazenamento: segue sem o texto */
    }
    nav('/criar?meme=1')
  }
}

function MemeEditor({ src: rawSrc, fallback, name, initial, template }: { src: string; fallback?: string; name: string; initial?: { top: string; bottom: string }; template?: string }) {
  const src = useBestSrc(rawSrc, fallback)
  const [top, setTop] = useState(initial?.top ?? '')
  const [bottom, setBottom] = useState(initial?.bottom ?? '')
  const [ideas, setIdeas] = useState<AiMeme[]>([])
  const [theme, setTheme] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const toMaker = useToMaker()
  useEffect(() => {
    setTop(initial?.top ?? '')
    setBottom(initial?.bottom ?? '')
    setIdeas([])
  }, [src, initial?.top, initial?.bottom])
  const suggest = async () => {
    if (!template) return
    setBusy('Pensando…')
    setErr('')
    try {
      const o = await aiMeme({ template, idea: theme })
      setIdeas(o)
      if (o[0]) {
        setTop(o[0].top)
        setBottom(o[0].bottom)
      }
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="panel grid gap-6 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] sm:p-6">
      {src ? <MemePreview src={src} top={top} bottom={bottom} /> : <div className="aspect-square w-full animate-pulse rounded-xl bg-surface" />}
      <div className="flex flex-col gap-4">
        <h3 className="text-xl">{name}</h3>
        <label className="grid gap-1.5 text-sm">
          <span className="text-muted">Texto de cima</span>
          <input className="field" maxLength={40} value={top} onChange={(e) => setTop(e.target.value)} placeholder="Ex.: EU NA SEGUNDA" />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="text-muted">Texto de baixo</span>
          <input className="field" maxLength={40} value={bottom} onChange={(e) => setBottom(e.target.value)} placeholder="Ex.: DEPOIS DO CAFÉ" />
        </label>
        {template && (
          <div className="rounded-xl bg-surface p-3">
            <p className="text-sm text-muted">Sem ideia? A IA escreve para você.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input className="field min-w-0 flex-1" maxLength={120} value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Tema (opcional): trabalho, futebol, dieta…" />
              <button type="button" className="btn-soft" onClick={suggest} disabled={!!busy}>{busy || '✨ Sugerir texto'}</button>
            </div>
            {ideas.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {ideas.map((o, i) => (
                  <button key={i} type="button" className="rounded-full bg-bg px-3 py-1.5 text-left text-xs ring-1 ring-line hover:ring-accent" onClick={() => { setTop(o.top); setBottom(o.bottom) }}>
                    {[o.top, o.bottom].filter(Boolean).join(' / ')}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {err && <p className="text-sm text-accent" role="alert">{err}</p>}
        <button type="button" className="btn-main mt-auto" disabled={!src} onClick={() => toMaker(src, top, bottom, name)}>Fazer figurinha com som →</button>
        <p className="text-xs text-muted">No próximo passo você coloca som e recebe no WhatsApp.</p>
      </div>
    </div>
  )
}

function AiTab() {
  const [idea, setIdea] = useState('')
  const [opts, setOpts] = useState<AiMeme[]>([])
  const [pick, setPick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    if (!idea.trim()) return
    setBusy(true)
    setErr('')
    try {
      const o = await aiMeme({ idea })
      setOpts(o)
      setPick(0)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const sel = opts[pick]
  return (
    <div className="grid gap-6">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); go() }}>
        <input className="field min-w-0 flex-1" maxLength={200} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Ex.: quando o pix cai e eu já gasto tudo" aria-label="Situação do meme" />
        <button className="btn-main" disabled={busy || !idea.trim()}>{busy ? 'Criando…' : '✨ Criar meme'}</button>
      </form>
      {err && <p className="text-accent" role="alert">{err}</p>}
      {opts.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Opções da IA">
            {opts.map((o, i) => (
              <button key={i} type="button" role="tab" aria-selected={i === pick} onClick={() => setPick(i)} className={`rounded-full px-4 py-2 text-sm ring-1 ${i === pick ? 'bg-ink text-paper ring-ink' : 'ring-line hover:ring-ink'}`}>
                Opção {i + 1}: {o.title}
              </button>
            ))}
          </div>
          {sel && <MemeEditor key={pick + sel.id} src={sel.kind === 'web' && sel.media ? sel.media : sel.image} fallback={sel.kind === 'web' ? sel.image : undefined} name={sel.title} initial={{ top: sel.top, bottom: sel.bottom }} template={sel.id.startsWith('imgflip-') ? sel.id : undefined} />}
        </>
      )}
    </div>
  )
}

function WebTab() {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<WebImage[]>([])
  const [sel, setSel] = useState<WebImage | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    if (!q.trim()) return
    setBusy(true)
    setErr('')
    setSel(null)
    try {
      setItems(await searchImages(q))
    } catch (e) {
      setErr((e as Error).message)
      setItems([])
    } finally {
      setBusy(false)
    }
  }
  if (sel) {
    return (
      <div className="grid gap-4">
        <button type="button" className="btn-ghost -ml-3 w-fit text-muted" onClick={() => setSel(null)}>← Voltar aos resultados</button>
        <MemeEditor src={sel.image} fallback={sel.thumb} name={sel.title || q} />
      </div>
    )
  }
  return (
    <div className="grid gap-5">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); go() }}>
        <input className="field min-w-0 flex-1" maxLength={80} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: chaves triste, faustão, gato assustado" aria-label="Buscar imagem na internet" />
        <button className="btn-main" disabled={busy || !q.trim()}>{busy ? 'Buscando…' : '🌐 Buscar'}</button>
      </form>
      {err && <p className="text-accent" role="alert">{err}</p>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {items.map((m, i) => (
          <button key={i} type="button" onClick={() => setSel(m)} className="group overflow-hidden rounded-xl bg-surface text-left ring-1 ring-line hover:ring-accent">
            <img src={m.thumb} alt="" loading="lazy" className="aspect-square w-full object-cover transition group-hover:scale-105" />
            <span className="block truncate px-2 py-1.5 text-xs text-muted">{m.source}</span>
          </button>
        ))}
      </div>
      {items.length > 0 && <p className="text-xs text-muted">Imagens encontradas na internet; elas têm dono. Use só para figurinhas pessoais.</p>}
    </div>
  )
}

function FamousTab() {
  const [all, setAll] = useState<MediaItem[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<MediaItem | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    searchMedia('memes', '', 1).then((d) => setAll(d.items)).catch((e) => setErr((e as Error).message))
  }, [])
  const list = useMemo(() => (q.trim() ? all.filter((m) => norm(m.title).includes(norm(q.trim()))) : all), [all, q])
  if (sel) {
    return (
      <div className="grid gap-4">
        <button type="button" className="btn-ghost -ml-3 w-fit text-muted" onClick={() => setSel(null)}>← Escolher outro meme</button>
        <MemeEditor src={sel.full} name={sel.title} template={sel.id} />
      </div>
    )
  }
  return (
    <div className="grid gap-5">
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: drake, gato, distracted…" aria-label="Buscar meme" />
      {err && <p className="text-accent" role="alert">{err}</p>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
        {list.slice(0, 60).map((m) => (
          <button key={m.id} type="button" onClick={() => setSel(m)} className="group overflow-hidden rounded-xl bg-surface text-left ring-1 ring-line hover:ring-accent">
            <img src={m.preview} alt="" loading="lazy" className="aspect-square w-full object-cover transition group-hover:scale-105" />
            <span className="block truncate px-2 py-1.5 text-xs">{m.title}</span>
          </button>
        ))}
      </div>
      {!all.length && !err && <p className="text-muted">Carregando memes…</p>}
    </div>
  )
}

function ImageTab() {
  const [prompt, setPrompt] = useState('')
  const [src, setSrc] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    if (!prompt.trim()) return
    setBusy(true)
    setErr('')
    try {
      const b = await aiImage(prompt)
      setSrc((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(b)
      })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid gap-6">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); go() }}>
        <input className="field min-w-0 flex-1" maxLength={200} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex.: um gato de óculos escuros tomando café" aria-label="Descrição da imagem" />
        <button className="btn-main" disabled={busy || !prompt.trim()}>{busy ? 'Desenhando… (uns segundos)' : '🎨 Gerar imagem'}</button>
      </form>
      {err && <p className="text-accent" role="alert">{err}</p>}
      {src && <MemeEditor src={src} name={prompt.slice(0, 40)} />}
    </div>
  )
}

export default function Memes() {
  const [tab, setTab] = useState<Tab>('ia')
  return (
    <section className="wrap py-12 sm:py-16">
      <p className="mono text-accent">Memes</p>
      <h1 className="mt-2 text-[clamp(2.25rem,5vw,4rem)] leading-[1]">Meme em figurinha, com IA</h1>
      <p className="mt-4 max-w-xl text-muted">Escolha um meme famoso, peça para a IA criar um a partir da sua ideia ou gere uma imagem nova. Depois é só colocar som e receber no WhatsApp.</p>
      <div className="mt-8 flex gap-2 overflow-x-auto" role="tablist" aria-label="Como fazer o meme">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`shrink-0 rounded-full px-4 py-2.5 ring-1 ${tab === id ? 'bg-ink text-paper ring-ink' : 'ring-line hover:ring-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted">{TABS.find(([id]) => id === tab)?.[2]}</p>
      <div className="mt-8">
        {tab === 'ia' && <AiTab />}
        {tab === 'web' && <WebTab />}
        {tab === 'famosos' && <FamousTab />}
        {tab === 'imagem' && <ImageTab />}
      </div>
      <Ad slot={ADS.bannerSlot} className="mt-12" minHeight={90} />
    </section>
  )
}

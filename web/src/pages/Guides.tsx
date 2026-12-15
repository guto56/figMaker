import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BotCta } from '../components/BotCta'
import { GUIDES, guideBySlug } from '../content/guides'

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })

function setDescription(text: string) {
  let m = document.querySelector('meta[name="description"]')
  if (!m) {
    m = document.createElement('meta')
    m.setAttribute('name', 'description')
    document.head.appendChild(m)
  }
  m.setAttribute('content', text)
}

export function GuidesIndex() {
  useEffect(() => {
    document.title = 'Guias de figurinhas para WhatsApp — Zapfig'
    setDescription('Guias práticos sobre figurinhas de WhatsApp: como fazer, figurinha com som, animada, tirar fundo, tamanhos, problemas comuns e mais.')
  }, [])
  return (
    <div className="wrap py-10">
      <h1 className="max-w-3xl text-[clamp(2.2rem,5vw,3.75rem)] leading-none">Guias de figurinhas para WhatsApp</h1>
      <p className="mt-5 max-w-2xl text-lg text-muted">
        Tudo o que aprendemos fazendo milhares de figurinhas: como fazer as suas, deixar com som, tirar o fundo, resolver problemas e usar bem nos grupos.
      </p>
      <ul className="mt-12 grid gap-4 md:grid-cols-2">
        {GUIDES.map((g) => (
          <li key={g.slug} className="panel p-6">
            <Link to={`/guias/${g.slug}`} className="block">
              <h2 className="text-2xl leading-tight hover:text-accent">{g.title}</h2>
            </Link>
            <p className="mt-3 text-muted">{g.description}</p>
            <p className="mono mt-4 text-sm text-muted">{g.minutes} min de leitura</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function GuidePage() {
  const { slug = '' } = useParams()
  const g = guideBySlug(slug)
  useEffect(() => {
    if (!g) return
    document.title = `${g.title} — Zapfig`
    setDescription(g.description)
  }, [g])
  if (!g) {
    return (
      <div className="wrap py-24">
        <h1 className="text-5xl">Guia não encontrado</h1>
        <Link to="/guias" className="btn-main mt-8">Ver todos os guias</Link>
      </div>
    )
  }
  const related = (g.related || []).map(guideBySlug).filter(Boolean)
  return (
    <article className="wrap py-10">
      <nav className="text-sm text-muted" aria-label="Você está em">
        <Link to="/guias" className="hover:text-accent">Guias</Link> <span aria-hidden="true">›</span>
      </nav>
      <h1 className="mt-3 max-w-3xl text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.05]">{g.title}</h1>
      <p className="mono mt-4 text-sm text-muted">Atualizado em {fmtDate(g.updated)} · {g.minutes} min de leitura</p>
      <div className="mt-8 max-w-2xl space-y-10 text-[17px] leading-relaxed">
        <p className="text-lg">{g.intro}</p>
        {g.sections.map((s) => {
          const List = s.ordered ? 'ol' : 'ul'
          return (
            <section key={s.h}>
              <h2 className="text-2xl">{s.h}</h2>
              {s.p.map((p, i) => <p key={i} className="mt-3 text-ink/90">{p}</p>)}
              {s.list && (
                <List className={`mt-3 space-y-2 pl-6 ${s.ordered ? 'list-decimal' : 'list-disc'}`}>
                  {s.list.map((li, i) => <li key={i}>{li}</li>)}
                </List>
              )}
            </section>
          )
        })}
      </div>
      <div className="mt-12 flex flex-wrap gap-3">
        <Link to="/criar" className="btn-main h-12 px-6 text-base">Criar minha figurinha</Link>
        <Link to="/como-usar" className="btn-soft h-12 px-6 text-base">Como usar</Link>
      </div>
      {related.length > 0 && (
        <section className="mt-16 border-t border-line pt-10" aria-labelledby="leia">
          <h2 id="leia" className="text-2xl">Leia também</h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {related.map((r) => (
              <li key={r!.slug} className="panel p-5">
                <Link to={`/guias/${r!.slug}`} className="hover:text-accent">{r!.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-16"><BotCta /></div>
    </article>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { WhatsAppIcon } from '../components/ReceiveWhatsApp'
import { SoundIcon } from '../components/StickerTile'
import { botInfo } from '../lib/api'
import { useFill } from '../lib/settings'

const pretty = (n: string) => (n.length === 13 ? `+${n.slice(0, 2)} ${n.slice(2, 4)} ${n.slice(4, 9)}-${n.slice(9)}` : n.length === 12 ? `+${n.slice(0, 2)} ${n.slice(2, 4)} ${n.slice(4, 8)}-${n.slice(8)}` : `+${n}`)

type Msg = { who?: string; color?: string; me?: boolean; kind: 'text' | 'photo' | 'sticker' | 'pix'; text?: string; img?: string; sound?: boolean; reply?: string }

// conversa de exemplo num grupo
const chat: Msg[] = [
  { who: 'Ana', color: '#b4415a', kind: 'photo', img: '/seed/cachorro-bom-dia.webp', text: 'fig bom dia' },
  { who: 'Zapfig', color: '#1f7a4d', kind: 'sticker', img: '/seed/cachorro-bom-dia.webp' },
  { who: 'Léo', color: '#2f6db5', kind: 'text', text: 'fig', reply: '🎬 Vídeo' },
  { who: 'Zapfig', color: '#1f7a4d', kind: 'sticker', img: '/seed/bebe-rindo.webp', sound: true },
  { who: 'Bia', color: '#8a5a12', kind: 'text', text: 'pagar' },
  { who: 'Zapfig', color: '#1f7a4d', kind: 'pix', text: '💠 Pix do plano · 30 dias no grupo' },
  { who: 'Zapfig', color: '#1f7a4d', kind: 'text', text: '✅ Pago! Grupo liberado para todos, sem limite 🎉' },
]

function Bubble({ m }: { m: Msg }) {
  const side = m.who ? 'mr-auto bg-paper' : 'ml-auto bg-[#d9fdd3]'
  if (m.kind === 'sticker')
    return (
      <li className="chat-in relative mr-auto">
        <img src={m.img} alt="Figurinha feita pelo Zapfig" className="sticker-land h-24 w-24 object-contain" />
        {m.sound && (
          <span className="absolute left-1 top-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink/70 text-paper" aria-label="Com som">
            <SoundIcon />
          </span>
        )}
      </li>
    )
  return (
    <li className={`chat-in max-w-[85%] rounded-2xl px-3 py-2 text-[15px] shadow-sm ${side}`}>
      {m.who && <p className="text-xs font-medium" style={{ color: m.color }}>{m.who}</p>}
      {m.reply && <p className="mb-1 rounded-lg border-l-4 border-[#2f6db5] bg-surface px-2 py-1 text-xs text-muted">{m.reply}</p>}
      {m.kind === 'photo' && <img src={m.img} alt="Foto enviada no grupo" className="mb-1 h-20 w-20 rounded-lg bg-surface object-contain p-2" />}
      {m.kind === 'pix' ? (
        <p>
          <span className="font-medium">{m.text}</span>
          <span className="mono mt-1 block truncate rounded bg-surface px-2 py-1 text-xs text-muted">00020101021226870014br.gov.bcb.pix…</span>
        </p>
      ) : (
        m.text && <p>{m.text}</p>
      )}
    </li>
  )
}

const commands: Array<[string, string]> = [
  ['fig', 'na legenda da foto, vídeo ou GIF: vira figurinha'],
  ['fig bom dia', 'coloca o texto “bom dia” na figurinha'],
  ['responder com fig', 'responda qualquer foto, vídeo ou figurinha do grupo'],
  ['fig sem som', 'vídeo sem o som (por padrão vai com som)'],
  ['fig plano', 'mostra até quando o grupo está liberado'],
  ['pagar', 'gera o Pix do plano no próprio grupo'],
]

const faqs: Array<[string, string]> = [
  ['Quem paga?', 'Qualquer pessoa do grupo. Ela manda "pagar", o Pix aparece no grupo e, quando o Mercado Pago confirma, o robô libera todo mundo. Pagar de novo soma mais 30 dias.'],
  ['Dá para usar sem pagar?', 'Dá. Sem plano, cada pessoa do grupo faz {GFREE} figurinhas por dia (separado das do privado). Quando acabarem, o robô avisa e a pessoa pode continuar no privado ou no site.'],
  ['O robô fica respondendo todo mundo?', 'Não. Ele só fala quando alguém chama com "fig", menciona o robô ou manda "pagar". O resto da conversa ele ignora e não guarda.'],
  ['Tem algum limite?', 'É sem limite para uso normal. Para o robô continuar rápido para todos, cada grupo pode fazer até {GDAILY} figurinhas por dia.'],
  ['E quando vencer?', 'O robô avisa no grupo 3 dias antes e no dia que vence. É só mandar "pagar" de novo.'],
  ['Como coloco o robô no grupo?', 'Salve o número do Zapfig nos contatos e, no grupo, toque em Dados do grupo → Adicionar membro. Se o grupo só deixa admins adicionarem, peça para um admin.'],
]

export default function Groups() {
  const fl = useFill()
  const [info, setInfo] = useState<{ number: string | null; link: string | null }>({ number: null, link: null })
  const [shown, setShown] = useState(1)
  useEffect(() => {
    botInfo().then(setInfo)
  }, [])
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(chat.length)
    const t = setInterval(() => setShown((n) => (n >= chat.length ? n : n + 1)), 1100)
    return () => clearInterval(t)
  }, [])
  const groupLink = info.number ? `https://wa.me/${info.number}?text=${encodeURIComponent('grupo')}` : null

  return (
    <div className="wrap py-10">
      <div className="grid items-start gap-10 lg:grid-cols-[1fr_420px]">
        <div className="enter">
          <p className="inline-flex items-center gap-2 rounded-full bg-[#e7f3ec] px-3 py-1 text-sm text-[#17603c]">
            <WhatsAppIcon className="h-4 w-4" /> Novo · Zapfig no grupo
          </p>
          <h1 className="mt-4 text-[clamp(2.4rem,5.6vw,4.25rem)] leading-[1] tracking-[-0.04em]">Figurinha na hora, direto no grupo</h1>
          <p className="mt-5 max-w-xl text-lg text-muted">
            Coloque o Zapfig no grupo e todo mundo faz figurinha sem limite: é só mandar foto, vídeo ou GIF com a legenda <b className="text-ink">fig</b>.
          </p>

          <div className="mt-8 grid max-w-xl gap-5 rounded-xl2 bg-[#e7f3ec] p-6 ring-1 ring-[#b9dcc8]">
            <p>
              <span className="block text-3xl tracking-[-0.03em] text-[#17603c]">Plano do grupo</span>
              <span className="text-[#2c4a3a]">{fl('{GROUP} por 30 dias, por Pix, para o grupo todo.')}</span>
            </p>
            <ul className="grid gap-2 text-[#2c4a3a]">
              <li>✅ Todos do grupo sem limite</li>
              <li>✅ Qualquer um paga por Pix, no próprio grupo</li>
              <li>✅ Vídeo vira figurinha animada com som</li>
              <li>🎁 Sem plano, cada pessoa faz {fl('{GFREE}')} por dia no grupo</li>
            </ul>
            {groupLink ? (
              <div className="flex flex-wrap gap-3">
                <a href={groupLink} target="_blank" rel="noopener noreferrer" className="nudge btn h-14 bg-[#1f7a4d] px-7 text-[17px] text-paper hover:bg-[#17603c]">
                  <WhatsAppIcon /> Quero no meu grupo
                </a>
              </div>
            ) : (
              <p className="text-muted">O robô está em manutenção. Volte em alguns minutos.</p>
            )}
          </div>

          <ol className="mt-10 grid gap-3 sm:grid-cols-3">
            {[
              ['Salve o número', info.number ? pretty(info.number) : 'O número do robô do Zapfig.'],
              ['Adicione no grupo', 'Dados do grupo → Adicionar membro → Zapfig.'],
              ['Mande “pagar”', 'O Pix aparece no grupo. Pagou, liberou.'],
            ].map(([t, d], i) => (
              <li key={t} className="panel p-4">
                <p className="mono text-sm text-muted">{i + 1}</p>
                <p className="mt-1 font-medium">{t}</p>
                <p className="mt-1 text-sm text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="lg:sticky lg:top-24">
          <div className="overflow-hidden rounded-[28px] ring-1 ring-line shadow-[0_20px_50px_-20px_rgba(28,29,31,0.35)]">
            <div className="flex items-center gap-3 bg-[#1f7a4d] px-4 py-3 text-paper">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-paper text-lg" aria-hidden="true">👥</span>
              <div className="leading-tight">
                <p className="font-medium">Família 💚</p>
                <p className="text-xs opacity-80">Ana, Bia, Léo, Zapfig</p>
              </div>
            </div>
            <ul className="flex h-[720px] flex-col justify-end gap-2 overflow-hidden bg-[#efe7dd] p-3" aria-label="Exemplo do Zapfig num grupo">
              {chat.slice(0, shown).map((m, i) => <Bubble key={i} m={m} />)}
            </ul>
          </div>
        </div>
      </div>

      <section className="mt-20 border-t border-line pt-12" aria-labelledby="grupo-comandos">
        <h2 id="grupo-comandos" className="text-3xl">Comandos no grupo</h2>
        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          {commands.map(([c, d]) => (
            <div key={c} className="panel flex items-baseline gap-3 p-4">
              <dt className="mono shrink-0 rounded bg-surface px-2 py-0.5 text-ink">{c}</dt>
              <dd className="text-muted">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-16" aria-labelledby="grupo-duvidas">
        <h2 id="grupo-duvidas" className="text-3xl">Dúvidas</h2>
        <div className="mt-6 grid gap-3">
          {faqs.map(([q, a]) => (
            <details key={q} className="panel group p-5">
              <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-4 text-lg">
                {q}
                <span className="text-muted transition group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="fade-in mt-3 max-w-2xl text-muted">{fl(a)}</p>
            </details>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          {groupLink && (
            <a href={groupLink} target="_blank" rel="noopener noreferrer" className="btn h-12 bg-[#1f7a4d] px-6 text-base text-paper hover:bg-[#17603c]">
              <WhatsAppIcon /> Quero no meu grupo
            </a>
          )}
          <Link to="/robo" className="btn-soft h-12 px-6 text-base">Robô no privado</Link>
        </div>
      </section>
    </div>
  )
}

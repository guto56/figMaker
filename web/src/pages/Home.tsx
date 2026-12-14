import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AdBanner } from '../components/Ad'
import { BotCta } from '../components/BotCta'
import { SoundIcon, StickerTile, useSound } from '../components/StickerTile'
import { StickerDialog } from '../components/StickerDialog'
import { SEED } from '../lib/seed'
import type { Sticker } from '../lib/store'
import { useFill } from '../lib/settings'

const pile = [
  { id: 'seed-e-o-pix', x: '6%', y: '4%', w: '46%', r: '-6deg', d: '0ms' },
  { id: 'seed-gato-bobo', x: '50%', y: '0%', w: '44%', r: '5deg', d: '90ms' },
  { id: 'seed-harold', x: '0%', y: '48%', w: '38%', r: '4deg', d: '180ms' },
  { id: 'seed-bebe-rindo', x: '34%', y: '40%', w: '40%', r: '-3deg', d: '270ms' },
  { id: 'seed-cavalo', x: '64%', y: '50%', w: '36%', r: '-8deg', d: '360ms' },
]

function PileSticker({ s, p }: { s: Sticker; p: (typeof pile)[number] }) {
  const { playing, play } = useSound((s.ogg as string) ?? null)
  return (
    <button
      type="button"
      onClick={play}
      className="enter sticker-hover absolute"
      style={{ left: p.x, top: p.y, width: p.w, ['--r' as string]: p.r, animationDelay: p.d }}
      aria-label={`Ouvir ${s.name}`}
      aria-pressed={playing}
    >
      <img src={s.webp as string} alt="" className={`w-full drop-shadow-[0_8px_14px_rgba(28,29,31,0.16)] ${playing ? 'playing' : ''}`} />
      <span className="absolute right-[4%] top-[4%] inline-flex h-9 w-9 items-center justify-center rounded-full bg-ink text-paper">
        <SoundIcon className="h-4 w-4" />
      </span>
    </button>
  )
}

const kinds = [
  { id: 'seed-drake', title: 'Figurinha de imagem', text: 'Uma foto ou print vira figurinha com fundo removido, contorno branco e texto de meme.' },
  { id: 'seed-kirby-ok', title: 'Figurinha animada', text: 'Um trecho de vídeo ou GIF vira WebP animada de até 10 segundos, comprimida para caber em 500 KB.' },
  { id: 'seed-macaco-disfarcando', title: 'Figurinha com som', text: 'Grave sua voz, envie um MP3 ou use o áudio do próprio vídeo. Sai em Opus, o formato que o WhatsApp toca.' },
]

const faq = [
  { q: 'O Zapfig é grátis?', a: 'Sim. No site você faz quantas figurinhas quiser, sem cadastro. O robô do WhatsApp tem algumas grátis por dia e, se quiser mais no mesmo dia, um plano por Pix.' },
  { q: 'Dá para usar o Zapfig num grupo do WhatsApp?', a: 'Dá. Coloque o robô no grupo e mande foto ou vídeo com a legenda "fig". O 1º dia é grátis; depois, com o plano do grupo ({GROUP} por 30 dias), todo mundo faz sem limite.' },
  { q: 'Como faço uma figurinha com som?', a: 'Escolha uma foto, GIF ou vídeo, toque em Som e grave sua voz, envie um áudio ou escolha um som de meme. A figurinha chega no WhatsApp junto com o áudio: toque nela para ouvir.' },
  { q: 'Como fazer figurinha animada?', a: 'Envie um vídeo ou GIF e escolha o trecho de até 10 segundos. O Zapfig comprime para menos de 500 KB, o limite do WhatsApp, e mantém o movimento.' },
  { q: 'Como tirar o fundo da foto?', a: 'No editor, toque em Tirar fundo. O recorte é feito no seu próprio celular ou computador, em poucos segundos, e a figurinha ganha um contorno branco.' },
  { q: 'Preciso instalar algum aplicativo?', a: 'Não. Tudo funciona no navegador do celular ou do computador. A figurinha pronta chega numa conversa do WhatsApp e você só toca nela e favorita.' },
  { q: 'Minhas fotos ficam salvas em algum lugar?', a: 'Não. As fotos e vídeos são processados no seu aparelho. Só a figurinha pronta é enviada, e só quando você pede para receber no WhatsApp.' },
  { q: 'Por que aparece um anúncio antes do código?', a: 'Os anúncios pagam o servidor e mantêm o site grátis. São poucos segundos e depois o código aparece.' },
]

const steps = [
  { t: 'Escolha a origem', d: 'Foto, print, GIF, vídeo ou um meme da busca.' },
  { t: 'Ajuste do seu jeito', d: 'Junte várias fotos, tire o fundo e escreva o texto.' },
  { t: 'Coloque o som', d: 'Grave, envie um áudio ou escolha um som de meme.' },
  { t: 'Receba no WhatsApp', d: 'Um toque no botão verde e ela chega no seu WhatsApp, com som.' },
]

export default function Home() {
  const fl = useFill()
  const [open, setOpen] = useState<Sticker | null>(null)
  const byId = (id: string) => SEED.find((s) => s.id === id)!

  return (
    <>
      <section className="wrap grid min-h-[calc(100dvh-4rem)] items-center gap-10 py-10 lg:grid-cols-[1.05fr_1fr]">
        <div className="enter max-w-xl">
          <h1 className="text-[clamp(2.6rem,6.4vw,5rem)] leading-[0.98] tracking-[-0.045em]">
            Figurinhas para WhatsApp com som, feitas no navegador
          </h1>
          <p className="mt-6 max-w-lg text-lg text-muted">
            Monte a figurinha a partir de uma foto, GIF ou vídeo, coloque até 10 segundos de áudio e receba no seu WhatsApp com um toque. Grátis e sem cadastro.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/criar" className="btn-main h-12 px-6 text-base">Criar figurinha</Link>
            <Link to="/robo" className="btn h-12 bg-[#1f7a4d] px-6 text-base text-paper hover:bg-[#17603c]">Fazer pelo WhatsApp</Link>
          </div>
          <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-line pt-5">
            <div><dt className="label">Tamanho</dt><dd className="mono mt-1 text-ink">512 × 512 px</dd></div>
            <div><dt className="label">Animada</dt><dd className="mono mt-1 text-ink">até 500 KB</dd></div>
            <div><dt className="label">Som</dt><dd className="mono mt-1 text-ink">até 10 s</dd></div>
          </dl>
        </div>
        <div className="relative mx-auto aspect-[1/0.95] w-full max-w-[560px]" aria-label="Figurinhas de exemplo; toque para ouvir">
          {pile.map((p) => <PileSticker key={p.id} s={byId(p.id)} p={p} />)}
        </div>
      </section>

      <section className="wrap py-20" aria-labelledby="tipos">
        <h2 id="tipos" className="max-w-2xl text-[clamp(2rem,4vw,3.25rem)] leading-[1.02]">Três tipos de figurinha no mesmo editor</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {kinds.map((k) => (
            <Link key={k.title} to="/criar" className="group panel flex flex-col p-6 transition hover:-translate-y-0.5 hover:ring-ink">
              <img src={byId(k.id).webp as string} alt="" className="sticker-hover mx-auto h-48 w-48 object-contain" />
              <h3 className="mt-6 text-2xl">{k.title}</h3>
              <p className="mt-2 text-muted">{k.text}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-paper py-20" aria-labelledby="passos">
        <div className="wrap grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <h2 id="passos" className="text-[clamp(2rem,4vw,3.25rem)] leading-[1.02]">Da foto ao seu WhatsApp em quatro passos</h2>
            <p className="mt-5 max-w-md text-muted">
              Funciona no navegador do celular ou do computador, inclusive no Mac. A figurinha chega numa conversa do WhatsApp e é só favoritar.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/criar" className="btn-main">Criar figurinha</Link>
              <Link to="/como-usar" className="btn-soft">Ver como usar</Link>
            </div>
          </div>
          <ol className="grid gap-px overflow-hidden rounded-xl2 bg-line ring-1 ring-line sm:grid-cols-2">
            {steps.map((s, i) => (
              <li key={s.t} className="bg-bg p-6">
                <span className="mono text-accent">{i + 1}</span>
                <h3 className="mt-3 text-xl">{s.t}</h3>
                <p className="mt-1.5 text-muted">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <AdBanner className="pt-16" />

      <div className="wrap pt-20">
        <BotCta />
      </div>

      <section className="wrap py-20" aria-labelledby="memes">
        <div className="panel grid gap-6 p-6 sm:grid-cols-[1.2fr_1fr] sm:items-center sm:p-10">
          <div>
            <p className="mono text-accent">Novo</p>
            <h2 id="memes" className="mt-2 text-[clamp(2rem,4vw,3.25rem)] leading-[1.02]">Memes com IA</h2>
            <p className="mt-3 max-w-md text-muted">Conte a situação e a IA escolhe o meme e escreve o texto. Ou pegue um meme famoso ou busque uma imagem. Vira figurinha com som em segundos.</p>
            <Link to="/memes" className="btn-main mt-6">Fazer um meme</Link>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {SEED.slice(0, 6).map((s) => <StickerTile key={s.id} sticker={s} onOpen={setOpen} />)}
          </div>
        </div>
      </section>
      <section className="wrap grid gap-10 pb-10 lg:grid-cols-[0.8fr_1.2fr]" aria-labelledby="faq">
        <div>
          <h2 id="faq" className="text-[clamp(2rem,4vw,3.25rem)] leading-[1.02]">Perguntas frequentes</h2>
          <p className="mt-4 max-w-sm text-muted">Tudo sobre figurinhas de WhatsApp com som, animadas e sem fundo. Passo a passo completo em <Link to="/como-usar" className="underline">Como usar</Link>.</p>
        </div>
        <div className="grid gap-px overflow-hidden rounded-xl2 bg-line ring-1 ring-line">
          {faq.map((f) => (
            <details key={f.q} className="group bg-bg p-5 open:bg-paper">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg">
                {f.q}
                <span className="text-muted transition group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 text-muted">{fl(f.a)}</p>
            </details>
          ))}
        </div>
      </section>
      <StickerDialog sticker={open} onClose={() => setOpen(null)} />
    </>
  )
}

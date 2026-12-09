import { useSettings } from '../lib/settings'

const CONTACT = 'alncorso@gmail.com'
const UPDATED = '5 de dezembro de 2026'

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="wrap max-w-3xl py-14">
      <h1 className="text-[clamp(2.2rem,5vw,3.5rem)] leading-[1.02]">{title}</h1>
      <p className="mt-3 text-sm text-muted">Atualizado em {UPDATED}</p>
      <div className="legal mt-10 grid gap-6 text-[17px] leading-relaxed [&_h2]:mt-4 [&_h2]:text-2xl [&_li]:ml-5 [&_li]:list-disc [&_ul]:grid [&_ul]:gap-1.5">{children}</div>
    </article>
  )
}

export function Privacy() {
  return (
    <Page title="Política de privacidade">
      <p>O Zapfig cria figurinhas para WhatsApp. Esta página explica quais dados passam pelo site e pelo robô, e o que fazemos com eles.</p>
      <h2>No site</h2>
      <ul>
        <li>Fotos, vídeos e áudios que você usa no editor são processados no seu próprio aparelho. Eles não são enviados para nós.</li>
        <li>Quando você toca em “Receber no meu WhatsApp”, enviamos só a figurinha pronta (e o som dela) para gerar um código. Esse arquivo fica guardado por pouco tempo e é apagado depois da entrega.</li>
        <li>Buscas de memes, imagens e sons passam pelo nosso servidor para consultar os serviços de busca. Não ligamos essas buscas a você.</li>
        <li>Figurinhas que você publica na galeria ficam públicas até você pedir a remoção.</li>
      </ul>
      <h2>No robô do WhatsApp</h2>
      <ul>
        <li>Usamos o seu número para entregar as figurinhas, contar o limite diário e liberar planos pagos.</li>
        <li>As figurinhas entregues ficam guardadas por até 60 dias para você pedir de novo pelo número (ex.: #230). Depois disso são apagadas.</li>
        <li>Pagamentos por Pix são processados pelo Mercado Pago. Não recebemos dados do seu banco ou cartão; guardamos só o valor, o plano e a data.</li>
      </ul>
      <h2>Anúncios e cookies</h2>
      <ul>
        <li>O site pode exibir anúncios do Google AdSense. O Google e seus parceiros usam cookies para mostrar anúncios com base em visitas anteriores a este e a outros sites.</li>
        <li>Você pode desativar anúncios personalizados em <a className="underline" href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">adssettings.google.com</a>. Saiba mais em <a className="underline" href="https://policies.google.com/technologies/ads?hl=pt-BR" target="_blank" rel="noopener noreferrer">como o Google usa dados de anúncios</a>.</li>
        <li>Usamos uma estatística de acesso sem cookies (Cloudflare) para saber quantas pessoas usam o site.</li>
      </ul>
      <h2>Seus direitos (LGPD)</h2>
      <p>Você pode pedir acesso, correção ou exclusão dos seus dados pelo e-mail <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </Page>
  )
}

export function Terms() {
  const st = useSettings()
  return (
    <Page title="Termos de uso">
      <p>Ao usar o Zapfig você concorda com estes termos.</p>
      <h2>O serviço</h2>
      <ul>
        <li>O site é grátis. O robô do WhatsApp tem um limite diário grátis e planos pagos opcionais para usar sem limite.</li>
        <li>O robô usa uma conexão não oficial com o WhatsApp e pode ficar fora do ar. O Zapfig não é afiliado ao WhatsApp nem à Meta.</li>
      </ul>
      <h2>O que você envia</h2>
      <ul>
        <li>Você é responsável pelas imagens, vídeos, sons e textos que usa. Use só conteúdo que você pode usar.</li>
        <li>É proibido usar o Zapfig para nudez, exploração de menores, ódio, ameaça, golpe ou qualquer coisa ilegal. Contas que fizerem isso são bloqueadas.</li>
        <li>Se você é dono de um conteúdo e quer removê-lo da galeria, mande o link da figurinha para <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</li>
      </ul>
      <h2>Planos pagos</h2>
      <ul>
        <li>O plano começa a valer quando o Mercado Pago confirma o Pix e dura o período escolhido (1, 7 ou 30 dias).</li>
        <li>O plano de grupo (30 dias) vale para o grupo em que foi pago, para todos os participantes, com uso justo de até {st.groupDaily} figurinhas por dia. Um novo pagamento soma mais 30 dias. Se o robô for removido do grupo, o tempo continua contando.</li>
      </ul>
      <h2>Anúncios</h2>
      <p>O site pode mostrar anúncios, inclusive por alguns segundos antes de liberar o código da figurinha. É isso que mantém o site grátis.</p>
    </Page>
  )
}

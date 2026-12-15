import { useEffect } from 'react'
import { Link } from 'react-router-dom'

export default function About() {
  useEffect(() => {
    document.title = 'Sobre o Zapfig'
  }, [])
  return (
    <div className="wrap py-10">
      <h1 className="max-w-3xl text-[clamp(2.2rem,5vw,3.75rem)] leading-none">Sobre o Zapfig</h1>
      <div className="mt-8 max-w-2xl space-y-5 text-[17px] leading-relaxed">
        <p>
          O Zapfig nasceu de uma vontade simples: fazer figurinha de WhatsApp sem instalar aplicativo cheio de anúncio, sem cadastro e, principalmente, com som. Ele é feito e mantido por Augusto Luiz, no Brasil.
        </p>
        <p>
          No site, a figurinha é feita no seu próprio aparelho: a foto ou o vídeo não precisa sair do celular para virar figurinha. Quando você pede para receber no WhatsApp, só a figurinha pronta é enviada, e ela fica guardada por no máximo 30 minutos.
        </p>
        <p>
          O robô no WhatsApp faz a mesma coisa pela conversa: você manda a foto, o vídeo ou o GIF, escolhe texto e som, e recebe a figurinha. Ele também funciona em grupos, onde todo mundo pode fazer figurinha com a legenda "fig".
        </p>
        <h2 className="pt-4 text-2xl">O que você encontra aqui</h2>
        <ul className="list-disc space-y-2 pl-6">
          <li><Link to="/criar" className="underline">Criar</Link>: figurinha de foto, vídeo, GIF e áudio de até 10 segundos.</li>
          <li><Link to="/memes" className="underline">Memes com IA</Link>: memes famosos com o seu texto e imagens geradas por IA.</li>
          <li><Link to="/guias" className="underline">Guias</Link>: como fazer, figurinha com som, tirar o fundo, tamanhos e solução de problemas.</li>
          <li><Link to="/robo" className="underline">Robô no WhatsApp</Link> e <Link to="/grupos" className="underline">robô no grupo</Link>.</li>
        </ul>
        <h2 className="pt-4 text-2xl">Contato</h2>
        <p>
          Dúvidas de uso: mande uma mensagem para o robô do Zapfig no WhatsApp, que responde na hora. Pedidos de remoção de conteúdo: use o botão de denúncia na página da figurinha ou do pacote; o conteúdo denunciado sai do ar. Leia também a <Link to="/privacidade" className="underline">política de privacidade</Link> e os <Link to="/termos" className="underline">termos de uso</Link>.
        </p>
        <p className="text-muted">O Zapfig não é afiliado ao WhatsApp nem à Meta.</p>
      </div>
    </div>
  )
}

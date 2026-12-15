// Guias do Zapfig: textos próprios e úteis sobre figurinhas de WhatsApp.
// Cada guia tem seções com parágrafos e, quando ajuda, uma lista de passos ou dicas.

export type Section = { h: string; p: string[]; list?: string[]; ordered?: boolean }
export type Guide = { slug: string; title: string; description: string; minutes: number; updated: string; intro: string; sections: Section[]; related?: string[] }

export const GUIDES: Guide[] = [
  {
    slug: 'como-fazer-figurinha-para-whatsapp',
    title: 'Como fazer figurinha para WhatsApp: passo a passo no celular e no computador',
    description: 'O jeito mais rápido de transformar foto, vídeo ou GIF em figurinha de WhatsApp, sem instalar app e sem cadastro.',
    minutes: 6,
    updated: '2026-12-15',
    intro:
      'Figurinha é a forma mais rápida de responder no WhatsApp: uma reação vale mais que uma frase inteira. A boa notícia é que dá para fazer a sua em menos de um minuto, com qualquer foto da galeria, um vídeo curto ou um GIF. Este guia mostra o caminho completo, do arquivo até a figurinha salva nas suas favoritas.',
    sections: [
      {
        h: 'O que você precisa',
        p: [
          'Só de um celular (Android ou iPhone) ou de um computador com navegador. Não é preciso instalar nenhum aplicativo: o Zapfig roda direto no navegador e faz a conversão no seu próprio aparelho.',
          'Qualquer imagem serve, mas as melhores figurinhas saem de fotos com o assunto bem destacado, de rostos com expressão marcante e de vídeos curtos em que algo engraçado acontece nos primeiros segundos.',
        ],
      },
      {
        h: 'Passo a passo pelo site',
        p: ['O caminho é o mesmo no celular e no computador:'],
        list: [
          'Abra zapfig.site/criar e toque em escolher arquivo. Pode ser foto, vídeo, GIF ou até uma figurinha que você já tem.',
          'Ajuste o enquadramento. A figurinha é quadrada (512 × 512 pixels), então centralize o que importa.',
          'Se quiser, escreva um texto em cima, embaixo ou nos dois. Frases curtas funcionam melhor: duas a quatro palavras são lidas de relance na conversa.',
          'Em vídeo, escolha se quer manter o som. Figurinha com som toca quando a pessoa toca nela.',
          'Toque em "Receber no meu WhatsApp". O WhatsApp abre com um código já escrito; é só enviar e a figurinha chega em segundos.',
          'Na conversa, toque e segure a figurinha e escolha Favoritar. Pronto: ela fica no seu painel de figurinhas.',
        ],
        ordered: true,
      },
      {
        h: 'Passo a passo pelo robô no WhatsApp',
        p: [
          'Se preferir nem abrir o site, mande a foto, o vídeo ou o GIF direto para o robô do Zapfig no WhatsApp. Ele pergunta, em etapas curtas, se você quer tirar o fundo, colocar texto e escolher um som (o do próprio vídeo, um áudio gravado por você ou um som de meme). No fim, manda a figurinha pronta.',
          'Também dá para pedir por escrito ou por áudio, por exemplo "gato dançando com a frase sextou". O robô procura imagens e vídeos com esse tema e você escolhe o que virar figurinha.',
        ],
      },
      {
        h: 'Dicas para a figurinha ficar boa',
        p: ['Pequenos cuidados fazem muita diferença no resultado:'],
        list: [
          'Corte perto do assunto: espaço vazio em volta deixa a figurinha pequena na conversa.',
          'Prefira fotos bem iluminadas; sombras fortes atrapalham a remoção de fundo.',
          'Em vídeo, o melhor momento deve estar nos primeiros segundos, porque a figurinha animada é curta.',
          'Texto em letras grandes e com contorno é legível até no tamanho pequeno da conversa.',
          'Evite marcas d\'água e bordas pretas de vídeos gravados da tela.',
        ],
      },
      {
        h: 'E no computador?',
        p: [
          'No computador o processo é igual. A diferença está no último passo: o botão "Receber no meu WhatsApp" abre o WhatsApp Web ou o aplicativo de desktop. Se você usa o WhatsApp só no celular, outra opção é baixar o arquivo .webp e enviá-lo pelo próprio WhatsApp Web, em "Figurinhas" → "Criar figurinha".',
        ],
      },
    ],
    related: ['tamanho-e-formato-de-figurinha-do-whatsapp', 'figurinha-com-som-no-whatsapp', 'como-tirar-o-fundo-da-foto-para-figurinha'],
  },
  {
    slug: 'figurinha-com-som-no-whatsapp',
    title: 'Figurinha com som no WhatsApp: como funciona e como fazer a sua',
    description: 'Entenda como a figurinha com áudio funciona, quanto tempo de som cabe e por que às vezes ela chega muda.',
    minutes: 5,
    updated: '2026-12-15',
    intro:
      'A figurinha com som juntou duas coisas que o brasileiro adora: o meme e o áudio. Ela aparece na conversa como uma figurinha comum, mas toca um som curto quando alguém toca nela. Aqui está o que dá para fazer, os limites do formato e como resolver os problemas mais comuns.',
    sections: [
      {
        h: 'Como ela funciona',
        p: [
          'A figurinha com som é uma figurinha animada que leva junto uma faixa de áudio curta. Na conversa ela se comporta como qualquer outra: aparece sem som, para não incomodar. Quando a pessoa toca nela, o áudio toca.',
          'Por isso, a parte visual precisa funcionar sozinha. Pense na imagem como a "piada" e no som como o complemento: quem rola a conversa sem tocar ainda entende a reação.',
        ],
      },
      {
        h: 'De onde pode vir o som',
        p: ['No Zapfig há três caminhos para o áudio:'],
        list: [
          'O som do próprio vídeo: o mais natural para cenas de filme, novela, futebol e vídeos virais.',
          'Um áudio seu: grave segurando o microfone, como num áudio comum do WhatsApp. Ótimo para piadas internas da família ou do grupo.',
          'Um som de meme da biblioteca: efeitos clássicos como risadas, "acerto miserável" e aplausos, para encaixar em qualquer imagem.',
        ],
      },
      {
        h: 'Limites do formato',
        p: [
          'O som tem no máximo 10 segundos. Na prática, de 2 a 5 segundos é o ideal: é o tempo de uma reação, e áudios longos perdem a graça.',
          'O arquivo da figurinha também tem limite de tamanho. Para caber, o vídeo é reduzido para 512 × 512 pixels e o áudio é comprimido. A qualidade continua boa para o celular, mas sons muito baixos ou com muito ruído ficam ainda piores; prefira trechos com a fala clara.',
        ],
      },
      {
        h: 'A figurinha chegou sem som. E agora?',
        p: ['Os motivos mais comuns, do mais frequente para o menos frequente:'],
        list: [
          'Ainda não foi tocada: o som só toca quando a pessoa toca na figurinha.',
          'O celular está no silencioso ou com o volume de mídia no zero.',
          'O WhatsApp está desatualizado. Atualize pela loja de aplicativos; o recurso chega aos poucos para todo mundo.',
          'A figurinha foi encaminhada a partir de um arquivo baixado. O WhatsApp ainda não lê o som de um arquivo .webp importado; receba pelo botão verde ou pelo robô.',
        ],
      },
      {
        h: 'Boas práticas',
        p: [
          'Use áudio de que você tem direito ou trechos curtos de cultura popular em tom de humor. Evite músicas inteiras, que além de não caberem podem ter problema de direitos autorais. E lembre que, em grupos grandes, uma figurinha com som alto pode assustar quem está com o celular no volume máximo: o bom senso vale também para memes.',
        ],
      },
    ],
    related: ['figurinha-sem-som-ou-que-nao-aparece', 'figurinha-animada-de-video-ou-gif', 'como-fazer-figurinha-para-whatsapp'],
  },
  {
    slug: 'tamanho-e-formato-de-figurinha-do-whatsapp',
    title: 'Tamanho e formato da figurinha do WhatsApp: medidas, peso e transparência',
    description: 'As especificações técnicas da figurinha do WhatsApp explicadas sem complicação: 512 × 512, WebP, limite de peso e fundo transparente.',
    minutes: 5,
    updated: '2026-12-15',
    intro:
      'Se você já tentou mandar uma imagem e ela não virou figurinha, ou virou uma figurinha borrada, o motivo quase sempre é o formato. O WhatsApp tem regras bem definidas para figurinhas. Conhecer essas medidas ajuda a preparar arquivos que ficam nítidos e chegam rápido.',
    sections: [
      {
        h: 'As medidas básicas',
        list: [
          'Formato do arquivo: WebP. É um formato de imagem moderno, que comprime bem e aceita transparência e animação.',
          'Tamanho: 512 × 512 pixels, sempre quadrado.',
          'Figurinha parada: até cerca de 100 KB.',
          'Figurinha animada: até cerca de 500 KB, com animação curta (no máximo uns 10 segundos).',
          'Fundo: pode ser transparente. Por isso as figurinhas "recortadas" parecem flutuar na conversa.',
        ],
        p: ['Essas são as referências usadas pelo próprio WhatsApp para figurinhas:'],
      },
      {
        h: 'Por que quadrado se minha foto é retangular?',
        p: [
          'A foto é encaixada no quadrado. Se ela for comprida, sobra espaço transparente nas laterais ou em cima e embaixo. Por isso vale cortar perto do assunto antes: quanto menos espaço vazio, maior a figurinha aparece na conversa.',
        ],
      },
      {
        h: 'Por que a minha figurinha ficou borrada?',
        p: [
          'O limite de peso obriga a comprimir a imagem. Fotos com muitos detalhes finos (folhas, cabelo, textura de tecido) e vídeos com muito movimento são os que mais sofrem. Algumas formas de melhorar:',
        ],
        list: [
          'Use imagens com o assunto grande e o fundo simples.',
          'Em vídeos, prefira trechos curtos; menos quadros por segundo significa mais qualidade em cada quadro.',
          'Tire o fundo: o transparente não "gasta" peso, sobrando mais para o assunto.',
        ],
      },
      {
        h: 'Fundo transparente na prática',
        p: [
          'Transparência é o que separa uma figurinha de uma simples foto quadrada. Ela é feita removendo o fundo da imagem e deixando só o contorno da pessoa, do bicho ou do objeto. O Zapfig faz isso automaticamente, com um modelo de recorte que roda no robô, e você pode desfazer se o resultado não ficar bom.',
          'Uma borda branca fina em volta do recorte ajuda a figurinha a aparecer tanto no tema claro quanto no escuro do WhatsApp.',
        ],
      },
      {
        h: 'E o ícone do pacote?',
        p: [
          'Pacotes de figurinhas têm um ícone menor, de 96 × 96 pixels, que aparece na aba de figurinhas. Quando você monta um pacote no Zapfig, a primeira figurinha vira esse ícone automaticamente.',
        ],
      },
    ],
    related: ['como-fazer-figurinha-para-whatsapp', 'como-tirar-o-fundo-da-foto-para-figurinha', 'figurinha-animada-de-video-ou-gif'],
  },
  {
    slug: 'como-tirar-o-fundo-da-foto-para-figurinha',
    title: 'Como tirar o fundo da foto para fazer figurinha (e deixar o recorte bonito)',
    description: 'Dicas práticas para escolher a foto certa e conseguir um recorte limpo, com fundo transparente, para suas figurinhas.',
    minutes: 5,
    updated: '2026-12-15',
    intro:
      'A figurinha recortada, sem fundo, é a mais clássica do WhatsApp: a pessoa ou o bicho "solto" na conversa. A remoção de fundo hoje é automática, mas a qualidade do recorte depende muito da foto que você escolhe. Estas dicas evitam aquelas bordas serrilhadas e pedaços do cenário que sobram.',
    sections: [
      {
        h: 'Como o recorte automático funciona',
        p: [
          'Um modelo de inteligência artificial olha a foto e decide, pixel por pixel, o que é o assunto principal e o que é cenário. Ele foi treinado com milhões de imagens, então reconhece bem pessoas, animais e objetos comuns.',
          'O ponto fraco são as fronteiras difíceis: cabelo solto contra um fundo parecido, objetos transparentes, mãos segurando coisas e várias pessoas abraçadas. Nesses casos o modelo pode cortar demais ou de menos.',
        ],
      },
      {
        h: 'Escolhendo a foto certa',
        list: [
          'Contraste: assunto claro em fundo escuro, ou o contrário. Camisa branca em parede branca é a receita do recorte ruim.',
          'Luz: luz de frente e uniforme. Contraluz deixa o contorno escuro e difícil de separar.',
          'Foco: a pessoa nítida e o fundo desfocado ajudam muito. O modo retrato do celular é ótimo para isso.',
          'Enquadramento: o assunto inteiro na foto, sem cortar a cabeça ou as mãos na borda.',
          'Um assunto só: em foto de grupo, o modelo tenta recortar todo mundo junto.',
        ],
        p: ['Antes de enviar, olhe a foto com estes critérios:'],
      },
      {
        h: 'Quando não tirar o fundo',
        p: [
          'Nem toda figurinha fica melhor recortada. Prints de conversa, cenas de filme em que o cenário faz parte da piada, memes com texto no fundo e fotos de paisagem funcionam melhor inteiros. No Zapfig você escolhe "manter o fundo" e a imagem inteira vira a figurinha.',
        ],
      },
      {
        h: 'O recorte ficou ruim. O que fazer?',
        list: [
          'Desfaça e tente outra foto da mesma cena, com mais contraste.',
          'Corte a foto antes, deixando só o assunto e um pouco de margem; o modelo erra menos com menos cenário.',
          'Se só um detalhe ficou de fora (um pedaço do cabelo, por exemplo), mantenha o fundo e coloque um texto: muitas vezes a figurinha fica até mais engraçada.',
        ],
        p: [],
      },
      {
        h: 'Privacidade',
        p: [
          'Recorte de rosto é um dado sensível. No Zapfig, a foto enviada ao robô é usada só para fazer a figurinha e não fica guardada em galeria pública. Mesmo assim, peça permissão antes de transformar a foto de alguém em figurinha e evite usar imagens de crianças de outras pessoas.',
        ],
      },
    ],
    related: ['tamanho-e-formato-de-figurinha-do-whatsapp', 'como-fazer-figurinha-para-whatsapp', 'direitos-autorais-e-uso-de-imagem-em-figurinhas'],
  },
  {
    slug: 'figurinha-animada-de-video-ou-gif',
    title: 'Figurinha animada: como transformar vídeo ou GIF em figurinha que se mexe',
    description: 'Como escolher o trecho, a duração e o enquadramento para fazer figurinhas animadas leves e nítidas a partir de vídeos e GIFs.',
    minutes: 5,
    updated: '2026-12-15',
    intro:
      'Figurinha animada é a reação em movimento: um aceno, uma risada, um gol, uma dança. Ela pode nascer de qualquer vídeo do celular, de um GIF ou de um trecho de vídeo viral. Como o formato é pequeno e curto, escolher bem o trecho é o que faz a diferença.',
    sections: [
      {
        h: 'Quanto tempo cabe',
        p: [
          'A figurinha animada é curta: alguns segundos, com no máximo cerca de 10. O ideal é um movimento completo que se repete bem em loop, como um aplauso ou um "joinha". O Zapfig usa o começo do vídeo, então corte antes para que o momento principal esteja logo no início.',
        ],
      },
      {
        h: 'Vídeo ou GIF?',
        p: [
          'GIFs já nascem curtos e em loop, então costumam virar ótimas figurinhas sem ajuste. Vídeos trazem som e mais qualidade de imagem, mas exigem escolher o trecho. Se a cena tem uma fala marcante, prefira o vídeo e mantenha o som: vira uma figurinha com áudio.',
        ],
      },
      {
        h: 'Como deixar leve e nítida',
        list: [
          'Recorte perto do assunto: o quadrado de 512 × 512 é pequeno.',
          'Menos movimento de câmera: vídeos tremidos ficam pesados e borrados.',
          'Fundo simples comprime melhor do que multidão ou folhagem balançando.',
          'Evite legendas originais do vídeo; elas ficam ilegíveis no tamanho da figurinha. Coloque o seu próprio texto curto.',
        ],
        p: ['O limite de peso da figurinha animada obriga a comprimir. Para o resultado ficar bom:'],
      },
      {
        h: 'Ideias que funcionam bem',
        list: [
          'Reações: risada, cara de espanto, revirar de olhos, palmas.',
          'Bom dia e boa noite animados, com texto grande.',
          'Gols e comemorações para o grupo do futebol.',
          'O pet fazendo alguma coisa engraçada (o campeão de reações nas famílias).',
        ],
        p: [],
      },
      {
        h: 'Por que minha figurinha animada não se mexe?',
        p: [
          'Algumas versões antigas do WhatsApp e alguns teclados de terceiros mostram só o primeiro quadro. Atualize o WhatsApp e envie pela própria aba de figurinhas. Se ela foi salva como imagem comum (e não como figurinha), apague e receba de novo pelo Zapfig.',
        ],
      },
    ],
    related: ['figurinha-com-som-no-whatsapp', 'tamanho-e-formato-de-figurinha-do-whatsapp', 'ideias-de-figurinhas-para-o-dia-a-dia'],
  },
  {
    slug: 'figurinha-sem-som-ou-que-nao-aparece',
    title: 'Figurinha não aparece, ficou sem som ou sumiu: soluções para os problemas mais comuns',
    description: 'Guia de solução de problemas para figurinhas do WhatsApp: sem som, sem animação, sumiram das favoritas ou não chegaram.',
    minutes: 6,
    updated: '2026-12-15',
    intro:
      'Quase todo problema com figurinha tem uma causa simples. Reunimos aqui os casos que mais aparecem no suporte do Zapfig, com o que fazer em cada um. Comece pelo primeiro item da lista de cada problema: na maioria das vezes ele já resolve.',
    sections: [
      {
        h: 'A figurinha com som está muda',
        list: [
          'Toque nela uma vez: o som só toca ao tocar.',
          'Confira o volume de mídia do celular e o modo silencioso.',
          'Atualize o WhatsApp na loja de aplicativos.',
          'Se ela veio de um arquivo baixado, receba de novo pelo botão "Receber no meu WhatsApp" ou pelo robô: o WhatsApp não lê o som de arquivos importados.',
          'No robô do Zapfig, cada figurinha tem um número (como #230). Mande esse número para o robô e ele envia a figurinha de novo.',
        ],
        p: [],
        ordered: true,
      },
      {
        h: 'A figurinha não chegou',
        list: [
          'Confirme que você enviou a mensagem com o código para o robô; só abrir a conversa não basta.',
          'Cada código vale 30 minutos e serve uma vez. Se expirou, gere outro no site.',
          'Veja se você não bloqueou o número do robô sem querer.',
          'Se o robô estiver em atualização, a figurinha é entregue quando ele voltar, sem precisar mandar de novo.',
        ],
        p: [],
        ordered: true,
      },
      {
        h: 'Sumiu das minhas favoritas',
        p: [
          'As favoritas ficam guardadas no aparelho e no backup do WhatsApp. Elas podem sumir ao trocar de celular sem restaurar o backup, ao reinstalar o WhatsApp ou ao limpar o armazenamento do app. Para não perder, ative o backup em Configurações → Conversas → Backup de conversas. As figurinhas feitas pelo robô do Zapfig podem ser pedidas de novo pelo número por até 60 dias.',
        ],
      },
      {
        h: 'A figurinha animada está parada',
        p: [
          'Atualize o WhatsApp. Teclados de outros aplicativos às vezes mostram só a imagem parada; envie pela aba de figurinhas do próprio WhatsApp. Se a figurinha foi salva como foto, ela perde a animação: receba de novo.',
        ],
      },
      {
        h: 'O WhatsApp não abriu quando toquei no botão',
        p: [
          'Alguns navegadores dentro de outros apps (como o do Instagram) bloqueiam a abertura do WhatsApp. Abra o zapfig.site no navegador do celular (Chrome ou Safari) e tente de novo. No computador, o botão abre o WhatsApp Web ou o aplicativo de desktop, se estiver instalado.',
        ],
      },
    ],
    related: ['figurinha-com-som-no-whatsapp', 'como-organizar-figurinhas-no-whatsapp', 'como-fazer-figurinha-para-whatsapp'],
  },
  {
    slug: 'como-organizar-figurinhas-no-whatsapp',
    title: 'Como organizar suas figurinhas no WhatsApp: favoritas, pacotes e limpeza',
    description: 'Dicas para achar a figurinha certa na hora: usar favoritas, montar pacotes por tema e apagar o que não usa mais.',
    minutes: 4,
    updated: '2026-12-15',
    intro:
      'Depois de algumas semanas colecionando figurinhas, achar a certa vira uma caça ao tesouro. Um pouco de organização resolve: as melhores ficam a um toque e as repetidas saem do caminho.',
    sections: [
      {
        h: 'Use as favoritas para as campeãs',
        p: [
          'Toque e segure uma figurinha na conversa e escolha Favoritar. Ela vai para a estrela no topo da aba de figurinhas. Deixe ali só as que você usa toda semana: o "bom dia", a risada, o "kkkk" e as reações do grupo da família. Favoritas demais viram bagunça de novo.',
        ],
      },
      {
        h: 'Monte pacotes por tema',
        p: [
          'Pacotes agrupam figurinhas parecidas: futebol, trabalho, pets, datas especiais. No Zapfig você monta um pacote com as suas figurinhas e compartilha o link; quem abre pode receber o pacote inteiro. Para o seu uso, pense em pacotes como pastas: fica fácil achar a figurinha da ocasião.',
        ],
      },
      {
        h: 'Faça uma limpeza de vez em quando',
        list: [
          'Na aba de figurinhas, toque em editar (ícone de lápis ou configurações) para tirar pacotes que você não usa.',
          'Nas favoritas, toque e segure para remover as repetidas ou que perderam a graça.',
          'Figurinhas recebidas e nunca salvas não ocupam a aba; ficam só na conversa.',
        ],
        p: [],
      },
      {
        h: 'Não perca tudo ao trocar de celular',
        p: [
          'Favoritas e pacotes vão junto no backup do WhatsApp. Antes de trocar de aparelho, faça um backup manual e restaure no celular novo durante a instalação do WhatsApp.',
        ],
      },
    ],
    related: ['figurinha-sem-som-ou-que-nao-aparece', 'ideias-de-figurinhas-para-o-dia-a-dia', 'figurinhas-no-grupo-do-whatsapp'],
  },
  {
    slug: 'figurinhas-no-grupo-do-whatsapp',
    title: 'Figurinhas no grupo do WhatsApp: robô, regras de convivência e boas ideias',
    description: 'Como usar um robô de figurinhas no grupo, combinar regras de bom senso e deixar o grupo mais divertido sem virar bagunça.',
    minutes: 5,
    updated: '2026-12-15',
    intro:
      'Grupo bom tem figurinha boa. Mas grupo com figurinha demais vira ruído e as pessoas silenciam a conversa. Este guia mostra como colocar um robô de figurinhas no grupo, que regras simples ajudam e que tipo de figurinha deixa a conversa mais viva.',
    sections: [
      {
        h: 'Como funciona um robô de figurinhas no grupo',
        p: [
          'O robô é um número de WhatsApp que participa do grupo. Quando alguém manda uma foto, vídeo ou GIF com a legenda "fig" (ou responde uma mídia com "fig"), ele devolve a figurinha ali mesmo, para todo mundo usar. Também dá para escrever um texto: "fig bom dia" coloca a frase embaixo da imagem.',
          'Com o Zapfig, o robô entra no grupo e o primeiro dia é grátis para todos. Depois, um plano mensal libera o uso sem limite para o grupo inteiro. Qualquer participante pode pagar por Pix ali mesmo.',
        ],
      },
      {
        h: 'Combine regras simples',
        list: [
          'Figurinha é reação, não conversa: uma por vez, sem sequência de dez seguidas.',
          'Nada de figurinha com foto de alguém do grupo sem a pessoa topar.',
          'Conteúdo pesado (violência, nudez, ofensas) fica fora, mesmo "de brincadeira".',
          'Em grupos de trabalho, combine se figurinha é bem-vinda ou não.',
        ],
        p: ['Grupos que combinam o básico brigam menos e silenciam menos:'],
      },
      {
        h: 'Ideias que animam o grupo',
        list: [
          'Pacote do grupo: as fotos mais engraçadas dos encontros viram figurinhas que só aquele grupo entende.',
          'Figurinha do dia: alguém escolhe uma foto e o grupo inteiro passa a usar.',
          'Datas especiais: aniversário de alguém vira figurinha com o nome da pessoa.',
          'Futebol: reações a gols e derrotas do time de cada um.',
        ],
        p: [],
      },
      {
        h: 'Evite que o robô vire spam',
        p: [
          'Um bom robô tem limite contra abuso: se alguém manda muitas mensagens seguidas, ele para de responder por alguns minutos. Isso protege o grupo de quem quer "testar" o robô sem parar. O robô do Zapfig também só fala quando é chamado; na conversa normal, ele fica quieto.',
        ],
      },
    ],
    related: ['ideias-de-figurinhas-para-o-dia-a-dia', 'como-organizar-figurinhas-no-whatsapp', 'figurinha-com-som-no-whatsapp'],
  },
  {
    slug: 'ideias-de-figurinhas-para-o-dia-a-dia',
    title: '30 ideias de figurinhas para o dia a dia (e como fazer cada tipo)',
    description: 'Ideias práticas de figurinhas para família, amigos e trabalho, com dicas de foto, texto e som para cada uma.',
    minutes: 6,
    updated: '2026-12-15',
    intro:
      'A melhor figurinha é a que resolve uma situação que se repete. Pense nas mensagens que você manda toda semana: o bom dia da família, o "já tô chegando", a cara de quem não acreditou no que leu. Cada uma delas pode virar uma figurinha sua.',
    sections: [
      {
        h: 'Para a família',
        list: [
          'Bom dia, boa tarde e boa noite com a foto do pet ou de uma flor do quintal.',
          '"Chegou bem?" com a foto da mãe ou da avó (com autorização, claro).',
          '"Amém" e "Deus abençoe" com texto grande e legível.',
          'Parabéns com a foto do aniversariante e o nome dele.',
          'O almoço de domingo com a frase "tá na mesa".',
        ],
        p: [],
      },
      {
        h: 'Para os amigos',
        list: [
          'Sua cara de espanto com "como assim?".',
          'Risada com som da sua própria gargalhada.',
          '"Sextou" com um vídeo dançando.',
          '"Tô saindo" com a foto mais atrasada que você tem.',
          'Comemoração de gol com o som da torcida.',
          'O clássico "kkkkk" com a pior foto do grupo (todo mundo de acordo).',
        ],
        p: [],
      },
      {
        h: 'Para o trabalho (com moderação)',
        list: [
          '"Visto ✅" para confirmar que leu.',
          '"Em reunião" com uma foto de café.',
          '"Pode deixar" com um joinha.',
          '"Bom fim de semana" na sexta à tarde.',
        ],
        p: ['Em grupos profissionais, figurinhas simples e positivas funcionam melhor:'],
      },
      {
        h: 'Reações que todo mundo precisa',
        list: [
          'Concordo, discordo e "depende".',
          'Coração, aplauso e "orgulho".',
          '"Não sei, só sei que foi assim."',
          'Choro de rir e choro de verdade.',
          'Revirar de olhos para quando alguém manda corrente.',
        ],
        p: [],
      },
      {
        h: 'Como fazer cada tipo',
        p: [
          'Reações com o rosto: tire a foto com o celular na altura dos olhos, com boa luz, e tire o fundo. Frases do dia a dia: use texto embaixo, com duas a quatro palavras. Momentos em movimento: grave dois ou três segundos de vídeo e mantenha o som se ele for parte da piada. Memes conhecidos: no Zapfig, escreva "meme" e a situação, e a IA sugere memes famosos que combinam, já com o texto.',
        ],
      },
    ],
    related: ['como-fazer-figurinha-para-whatsapp', 'figurinha-animada-de-video-ou-gif', 'figurinhas-no-grupo-do-whatsapp'],
  },
  {
    slug: 'direitos-autorais-e-uso-de-imagem-em-figurinhas',
    title: 'Direitos autorais e uso de imagem em figurinhas: o que pode e o que evitar',
    description: 'Um guia em linguagem simples sobre usar fotos de pessoas, personagens, marcas e trechos de vídeo em figurinhas.',
    minutes: 5,
    updated: '2026-12-15',
    intro:
      'Figurinha é brincadeira, mas usa imagens e sons que têm dono. Este guia não é aconselhamento jurídico; é um resumo de bom senso para você fazer figurinhas sem problema e sem constranger ninguém.',
    sections: [
      {
        h: 'Fotos de pessoas',
        p: [
          'A imagem de uma pessoa é protegida por lei no Brasil. Para uso entre amigos, o mais importante é a autorização e o respeito: transformar a foto de alguém em figurinha sem que a pessoa saiba pode virar constrangimento, principalmente se a figurinha circular para fora do grupo.',
        ],
        list: [
          'Peça permissão antes de fazer figurinha com o rosto de alguém.',
          'Não use fotos de crianças de outras pessoas.',
          'Nunca faça figurinha para humilhar, expor ou assediar alguém.',
          'Se alguém pedir para parar de usar uma figurinha com a foto dela, pare.',
        ],
      },
      {
        h: 'Personagens, marcas e vídeos',
        p: [
          'Personagens de desenhos, filmes e jogos, logos de marcas e trechos de programas pertencem a quem os criou. O uso pessoal, curto e em tom de humor, como reação numa conversa, é o que as pessoas fazem no dia a dia. Já vender figurinhas com personagens ou marcas de terceiros, ou usá-las para propaganda, pode trazer problema.',
        ],
      },
      {
        h: 'Músicas e sons',
        p: [
          'Trechos de música também têm direitos. Na figurinha com som, prefira sons curtos de reação, efeitos sonoros ou áudios gravados por você. Evite colocar trechos longos de músicas.',
        ],
      },
      {
        h: 'Figurinhas públicas',
        p: [
          'Quando você compartilha um pacote pelo link, qualquer pessoa com o link pode ver e receber as figurinhas. Antes de compartilhar, confira se não há fotos pessoais de outras pessoas ou conteúdo que você não gostaria de ver circulando. No Zapfig, é possível denunciar conteúdo impróprio, que é retirado do ar.',
        ],
      },
    ],
    related: ['como-tirar-o-fundo-da-foto-para-figurinha', 'figurinhas-no-grupo-do-whatsapp', 'como-fazer-figurinha-para-whatsapp'],
  },
]

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug)

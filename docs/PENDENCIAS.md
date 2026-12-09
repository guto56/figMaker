# Pendências

Atualizado em 30/11/2026.

## Feito recentemente
- **Robô no WhatsApp** (+55 65 99246-3819), na Oracle Cloud:
  - conversa em etapas numeradas (1/3 fundo, 2/3 texto, 3/3 som) com "Voltar" em todas;
  - tirar o fundo da foto (com opção de desfazer), texto em cima, embaixo ou nos dois (pedidos separados);
  - som do próprio vídeo, outro áudio, som de meme (4 principais + busca) ou sem som, sempre com prévia;
  - transformar uma figurinha recebida em outra (com texto e/ou som);
  - IA (OpenRouter, Gemini 2.5 Flash Lite) para perguntas e dúvidas fora do roteiro, com proteção contra manipulação;
  - figurinha e áudio sempre como arquivos únicos (o celular não reaproveita versões antigas sem som);
  - reenvio quando o celular pede a mensagem de novo; primeira mensagem de contato novo não se perde;
  - ignora contas comerciais verificadas (selo azul) e a lista de números bloqueados;
  - limite de 2 por dia no privado (era 3, mudou em 09/12); números sem limite e bloqueados são editados pelo site, sem mexer no servidor;
  - atualização, versão e logs à distância pelo site (sem Cloud Shell);
  - assinatura "feito por Augusto Luiz";
  - toda figurinha leva "zapfig.site #número" como nome do pacote e zapfig.site como autor (propaganda quando encaminhada).
- **Site/Worker:** sinal de vida, alerta e códigos de envio no banco D1 (o KV grátis estourava); limites de publicação na galeria.
- **Segurança:** revisão de 29/11 (IA, robô, limites) e reteste com 85 PASS, ver `SECURITY_REPORT.md`.

## Para fazer manualmente (dono)
- **Limite de gasto na chave da OpenRouter** (openrouter.ai/keys → editar → Credit limit).
- **Trocar as chaves coladas no chat:** OpenRouter, Cloudflare, KLIPY e Freesound.
- **Perfil do robô no WhatsApp:** foto com o logo (`docs/zapfig-logo-whatsapp.png`), nome "Zapfig" e recado.
- **Alerta no celular:** assinar o tópico do ntfy (app ntfy) para saber quando o robô cair.

## Dinheiro (sem cobrar)
1. **Pix no limite do robô (Mercado Pago):** no ar. Preços: 1 dia R$ 0,99, 7 dias R$ 2,49, 30 dias R$ 4,90.
2. **Google AdSense** no site: código pronto (espera de 10 s com anúncio antes do código, faixas na home e em memes, anúncios automáticos, privacidade, termos e FAQ). ID da conta, ads.txt e código de verificação prontos. Falta: aprovação do Google e os 2 blocos (VITE_ADSENSE_SLOT_WAIT, VITE_ADSENSE_SLOT_BANNER em web/.env.production); depois ligar o Offerwall (vídeo para liberar o código).
   - **Monetag** (só até o AdSense aprovar): arquivo de verificação em web/public/sw.js (zona 12429253). Vignette (zona 12429397) ligada pelo web/.env.production; enquanto ligada, o CSP libera scripts/frames https. Ao aprovar o AdSense: apagar VITE_MONETAG_* e voltar o CSP (script-src, frame-src e connect-src sem "https:").
3. **Pacotes patrocinados** por lojas e influenciadores locais.
4. **Plano para grupos:** pronto (bot/groups.mjs). R$ 9,90 por 30 dias por Pix, pago no próprio grupo ("pagar"), liberação pelo ID do grupo só com o pagamento confirmado, tempo soma, aviso 3 dias antes e ao vencer, sem plano, 2 grátis por pessoa por dia no grupo (separado do privado; ao acabar, marca a pessoa e indica o privado/site), teto de 150 por dia por grupo. No grupo: mídia com a legenda "fig" ou resposta com "fig"; "fig plano", "fig ajuda". No privado: "grupo" explica como adicionar. Dono, no grupo: "fig liberar 30", "fig encerrar grupo", "pagar teste" (R$ 0,01, 1 hora).

## Tráfego do site (a fazer)

- **SEO das figurinhas e pacotes:** página de cada figurinha/pacote da galeria com título pesquisável ("figurinha do X para WhatsApp"), sitemap e Google Search Console.
- **Robô empurrando para o site:** depois de cada figurinha, link "veja mais no site" com o pacote; hoje só manda para o site quando acaba o limite.
- **Vídeos curtos (TikTok, Reels, Shorts):** figurinha com som sendo feita em 10 s em cima de meme do momento.
- **Figurinhas do momento:** quando um meme viraliza, publicar o pacote no mesmo dia e divulgar.
- **Grupos grandes:** divulgar em grupos de memes e de figurinhas (cada grupo com o robô traz gente nova).

## Próximas funcionalidades (ordem sugerida)
0. **Código do site entregue uma vez só:** se a pessoa repete o mesmo `ZAPFIG <código>` enquanto o robô está fora do ar, ao voltar ele entrega a figurinha repetida (visto em 01/12 com o código 3NAMAJ, entregue 3 vezes). Guardar os códigos em andamento para não repetir.
1. **Galeria no D1:** tirar as figurinhas publicadas do KV (limite de 1000 gravações por dia) ou ativar o R2.
2. **Painel simples de uso:** figurinhas por dia (site e robô), pessoas atendidas, uso e gasto da IA.
3. **Escolher o trecho** do áudio ou do vídeo (hoje usa os primeiros 10 segundos).
4. **Prévia do texto** antes da etapa do som.
5. **Pacote inteiro pelo WhatsApp:** "Receber no WhatsApp" na página do pacote.
6. **Figurinha por IA:** descrever e o Zapfig desenha; também no robô.
7. **Voz por texto (TTS)** e **legenda automática** do áudio.
8. **Editor do site:** imagem sobre vídeo, texto livre, emojis, efeitos animados, modelos prontos; readicionar "Partir de uma figurinha da galeria".
9. **Galeria:** "Fazer a minha versão", ranking semanal, figurinha do dia, coleções.
10. **Mídia de visualização única:** foto ou vídeo enviado como "ver uma vez" também vira figurinha (privado e grupo).
11. **IA no grupo:** o robô responder como assistente de IA nos grupos (pedidos escritos/por áudio, memes, busca), não só mídia com *fig*.

## Segurança/limpeza (da revisão de 09/12)
- **Item 7:** `robots.txt`, `sitemap.xml` e página "não encontrada" com status 404 (hoje tudo responde 200 com a página inicial). Aguarda liberar SEO.
- **Item 10:** atualizar o Baileys (mensagens ilegíveis em grupo, "No session found").

## Adiado
- App Android.
- Mover o robô para a máquina ARM (mc-hermes tem 12 GB, mas está com o Minecraft).
- Desligar ou apagar a máquina `zapfig-bot` sobrando (163.176.216.50), que não é usada.

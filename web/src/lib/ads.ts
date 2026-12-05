// Anúncios do Google AdSense. Ficam desligados até existir o ID da conta (VITE_ADSENSE_CLIENT, ex.: ca-pub-123…).
// Os IDs não são segredo: vão em web/.env.production.
const env = import.meta.env as Record<string, string | undefined>

export const ADS = {
  client: (env.VITE_ADSENSE_CLIENT || '').trim(),
  // bloco que aparece enquanto a figurinha "fica pronta" (antes do código)
  waitSlot: (env.VITE_ADSENSE_SLOT_WAIT || '').trim(),
  // bloco no meio das páginas (home, memes, criar)
  bannerSlot: (env.VITE_ADSENSE_SLOT_BANNER || '').trim(),
  // segundos de espera antes de mostrar o código
  waitSeconds: Number(env.VITE_ADS_WAIT_SECONDS || 10),
}

/** Para ver a tela de espera sem conta de anúncios: abra o site com ?anuncio=1 */
export const adsPreview = () => {
  try {
    return new URLSearchParams(location.search).has('anuncio') || sessionStorage.getItem('zf-ad-preview') === '1'
  } catch {
    return false
  }
}
try {
  if (new URLSearchParams(location.search).has('anuncio')) sessionStorage.setItem('zf-ad-preview', '1')
} catch {
  /* sem storage */
}

// a espera de 10 s só existe quando há um anúncio para mostrar nela
export const adsOn = () => !!(ADS.client && ADS.waitSlot) || adsPreview()

let loaded = false
/** Carrega o script do AdSense uma vez (também liga os anúncios automáticos: rodapé fixo e vinheta). */
export function loadAds() {
  if (loaded || !ADS.client) return
  loaded = true
  // o index.html já traz o script (o Google verifica o site por ele)
  if (document.querySelector('script[src*="adsbygoogle.js"]')) return
  const s = document.createElement('script')
  s.async = true
  s.crossOrigin = 'anonymous'
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADS.client)}`
  document.head.appendChild(s)
}

const MONETAG_ZONE = (env.VITE_MONETAG_VIGNETTE_ZONE || '').trim()
const MONETAG_SRC = (env.VITE_MONETAG_VIGNETTE_SRC || '').trim()
let monetag = false
/** Vinheta do Monetag (tela cheia ao trocar de página). Só enquanto o AdSense não aprova. */
export function loadMonetag() {
  if (monetag || !MONETAG_ZONE || !/^https:\/\/[a-z0-9.-]+\//.test(MONETAG_SRC)) return
  monetag = true
  const s = document.createElement('script')
  s.dataset.zone = MONETAG_ZONE
  s.src = MONETAG_SRC
  document.body.appendChild(s)
}

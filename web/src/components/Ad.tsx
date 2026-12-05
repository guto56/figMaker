import { useEffect, useRef } from 'react'
import { ADS, adsPreview, loadAds } from '../lib/ads'

declare global {
  interface Window {
    adsbygoogle?: unknown[]
  }
}

/** Um bloco de anúncio. Sem conta configurada não mostra nada (ou um quadro de exemplo com ?anuncio=1). */
export function Ad({ slot, className = '', minHeight = 100 }: { slot: string; className?: string; minHeight?: number }) {
  const ref = useRef<HTMLModElement>(null)
  useEffect(() => {
    if (!ADS.client || !slot || !ref.current) return
    loadAds()
    try {
      ;(window.adsbygoogle = window.adsbygoogle || []).push({})
    } catch {
      /* bloqueador de anúncio */
    }
  }, [slot])

  if (!ADS.client || !slot) {
    if (!adsPreview()) return null
    return (
      <div className={`flex items-center justify-center rounded-xl2 border border-dashed border-line bg-paper text-sm text-muted ${className}`} style={{ minHeight }}>
        Espaço do anúncio
      </div>
    )
  }
  return (
    <div className={className} style={{ minHeight }}>
      <p className="label mb-1 text-center">Publicidade</p>
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADS.client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  )
}

/** Faixa de anúncio entre seções das páginas. */
export function AdBanner({ className = '' }: { className?: string }) {
  return <Ad slot={ADS.bannerSlot} className={`wrap ${className}`} minHeight={90} />
}

// Preços atuais (o site manda a cada sinal de vida; o painel muda). Padrões iguais aos do site.
export const PRICES = { day: 0.99, week: 2.49, month: 4.9, group: 9.9 }
export function setPrices(p) {
  if (!p || typeof p !== 'object') return
  for (const k of Object.keys(PRICES)) {
    const v = Number(p[k])
    if (v >= 0.1 && v <= 999) PRICES[k] = Math.round(v * 100) / 100
  }
}
export const brl = (v) => `R$ ${Number(v).toFixed(2).replace('.', ',')}`

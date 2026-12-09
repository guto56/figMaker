// Painel em página própria: sem anúncios nem scripts de terceiros (a senha nunca divide a página com eles).
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import Lq from './pages/Lq'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lq />
  </StrictMode>,
)

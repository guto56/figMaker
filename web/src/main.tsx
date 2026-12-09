import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'

// senha antiga do painel guardada aqui: sai (o painel agora guarda só na aba)
try {
  localStorage.removeItem('lq7k')
} catch {
  /* sem armazenamento */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

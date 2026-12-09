import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import Home from './pages/Home'
import { Privacy, Terms } from './pages/Legal'

const Maker = lazy(() => import('./pages/Maker'))
const Memes = lazy(() => import('./pages/Memes'))
const HowTo = lazy(() => import('./pages/HowTo'))
const StickerPage = lazy(() => import('./pages/StickerPage'))
const PackPage = lazy(() => import('./pages/PackPage'))
const PackBuilder = lazy(() => import('./pages/PackBuilder'))
const RobotPage = lazy(() => import('./pages/RobotPage'))
const Groups = lazy(() => import('./pages/Groups'))
const Lq = lazy(() => import('./pages/Lq'))

function NotFound() {
  return (
    <div className="wrap py-24">
      <h1 className="text-5xl">Página não encontrada</h1>
      <a href="/" className="btn-main mt-8">Voltar ao início</a>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="wrap py-24 text-muted">Carregando…</div>}>
        <Routes>
          <Route path="lontra-quartzo-x7k2" element={<Lq />} />
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="criar" element={<Maker />} />
            <Route path="memes" element={<Memes />} />
            <Route path="galeria" element={<Navigate to="/memes" replace />} />
            <Route path="como-usar" element={<HowTo />} />
            <Route path="f/:id" element={<StickerPage />} />
            <Route path="p/:id" element={<PackPage />} />
            <Route path="pacote/novo" element={<PackBuilder />} />
            <Route path="robo" element={<RobotPage />} />
            <Route path="grupos" element={<Groups />} />
            <Route path="privacidade" element={<Privacy />} />
            <Route path="termos" element={<Terms />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

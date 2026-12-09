import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import Home from './Home.jsx'
import Storyteller from './Storyteller.jsx'
import { Splash } from './ui.jsx'

// 路由：#/ 门脸首页；#/play 说书人魔典
function parseHash() {
  return location.hash.replace(/^#/, '').split('?')[0]
}

function App() {
  const [path, setPath] = useState(parseHash)
  const [meta, setMeta] = useState(null)
  const [err, setErr] = useState(false)

  useEffect(() => {
    const onHash = () => setPath(parseHash())
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    let t
    const load = () => fetch('/api/meta')
      .then((r) => { if (!r.ok) throw new Error(); return r.json() })
      .then((m) => { setMeta(m); setErr(false) })
      .catch(() => { setErr(true); t = setTimeout(load, 3000) })
    load()
    return () => clearTimeout(t)
  }, [])

  if (!meta) return err ? <Splash title="连不上服务器"><p>检查一下网络，页面会自动重试。</p></Splash> : <Splash loading />
  if (path === '/play' || path === '/st') return <Storyteller meta={meta} />
  return <Home meta={meta} />
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)

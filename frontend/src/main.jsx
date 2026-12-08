import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import Storyteller from './Storyteller.jsx'
import { Splash } from './ui.jsx'

function App() {
  const [meta, setMeta] = useState(null)
  const [err, setErr] = useState(false)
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
  return <Storyteller meta={meta} />
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)

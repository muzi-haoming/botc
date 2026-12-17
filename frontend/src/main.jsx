import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { createRoom, listRooms } from './api.js'
import Admin from './Admin.jsx'
import Home from './Home.jsx'
import Storyteller from './Storyteller.jsx'
import { Splash } from './ui.jsx'

// 路由：#/ 门脸首页与房间列表；#/room/<房间号> 说书人魔典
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

  const isAdmin = path.replace(/^\/+|\/+$/g, '') === 'admin'

  useEffect(() => {
    if (isAdmin) return
    if (meta) return
    let t
    const load = () => fetch('/api/meta')
      .then((r) => { if (!r.ok) throw new Error(); return r.json() })
      .then((m) => { setMeta(m); setErr(false) })
      .catch(() => { setErr(true); t = setTimeout(load, 3000) })
    load()
    return () => clearTimeout(t)
  }, [isAdmin, meta])

  // 兼容旧链接 #/play / #/st：自动跳到最近房间或新建一个房间
  useEffect(() => {
    if (path === '/play' || path === '/st') {
      const latest = listRooms()[0] || createRoom()
      location.replace(`#/room/${latest.id}`)
    }
  }, [path])

  // 隐蔽管理员统计路由（兼容 #/admin 与 #admin），不依赖 /api/meta，避免计入普通访客访问量
  if (isAdmin) return <Admin />
  if (!meta) return err ? <Splash title="连不上服务器"><p>检查一下网络，页面会自动重试。</p></Splash> : <Splash loading />
  const m = path.match(/^\/room\/([A-Za-z0-9]{6})\/?$/)
  if (m) return <Storyteller key={m[1].toUpperCase()} meta={meta} roomId={m[1].toUpperCase()} />
  return <Home meta={meta} />
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)

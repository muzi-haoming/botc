import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { tokenFor } from './api.js'
import Home from './Home.jsx'
import Join from './Join.jsx'
import Storyteller from './Storyteller.jsx'
import Player from './Player.jsx'
import { Splash } from './ui.jsx'

// 路由：#/ 首页；#/r/房间 进房占座；#/r/房间/st?k= 说书人；#/r/房间/p/座位?k= 玩家
function parse() {
  const [path, q = ''] = location.hash.replace(/^#/, '').split('?')
  return { path, k: new URLSearchParams(q).get('k') }
}

function App() {
  const [route, setRoute] = useState(parse)
  const [meta, setMeta] = useState(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    const f = () => setRoute(parse())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  useEffect(() => {
    let t
    const load = () => fetch('/api/meta').then((r) => { if (!r.ok) throw new Error(); return r.json() })
      .then((m) => { setMeta(m); setErr(false) }).catch(() => { setErr(true); t = setTimeout(load, 3000) })
    load()
    return () => clearTimeout(t)
  }, [])
  if (!meta) return err ? <Splash title="连不上服务器"><p>检查一下网络，页面会自动重试。</p></Splash> : <Splash loading />
  const m = route.path.match(/^\/r\/([A-Za-z0-9]{6})(?:\/(st|p\/(\d+)))?\/?$/)
  if (!m) {
    if (['', '/', 'roles'].includes(route.path)) return <Home meta={meta} /> // #roles 是首页里的锚点
    return <Splash title="没有这个页面"><p>链接可能不完整。</p><a className="btn" href="#/">回首页</a></Splash>
  }
  const room = m[1].toUpperCase()
  if (m[2] === 'st') return <Storyteller key={room} meta={meta} room={room} k={route.k} />
  if (m[3]) {
    const k = route.k || tokenFor(room, +m[3]) // 令牌存下后地址栏里不再带着；每个座位各存各的
    return <Player key={room + m[3]} meta={meta} room={room} seat={+m[3]} k={k} />
  }
  return <Join key={room} room={room} />
}

try { localStorage.removeItem('botc_setup_names') } catch { /* 旧版本跨房间共用的名字记录，不再使用 */ }
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)

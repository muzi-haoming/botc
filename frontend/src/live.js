import { useEffect, useRef, useState } from 'react'

// 实时视图：先 HTTP 拿一次，再连 WebSocket 接推送；断线自动重连，连不上时每 3 秒轮询兜底。
// 返回 [视图, 设置视图（HTTP 响应也走这里）, 连接状态, 服务器时钟偏差 ms]
export function useLive(getUrl, wsPath) {
  const [view, setView] = useState(null)
  const [err, setErr] = useState(null)
  const [online, setOnline] = useState(false)
  const skew = useRef(0)

  useEffect(() => {
    let live = true
    let ws = null
    let poll = null
    let retry = null
    let beat = null
    let delay = 1000
    const take = (d) => {
      if (!live) return
      if (d.now) skew.current = d.now * 1000 - Date.now()
      setView(d.view || d)
      setErr(null)
    }
    const load = () => fetch(getUrl.url, { headers: getUrl.headers || {} })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}))
        if (!r.ok) { const e = new Error(j.detail || `请求失败（${r.status}）`); e.status = r.status; throw e }
        take(j)
      }).catch((e) => { if (live) setErr(e) })
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}${wsPath}`)
      ws.onopen = () => {
        setOnline(true); delay = 1000
        clearInterval(poll); poll = null
        beat = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000)
      }
      ws.onmessage = (m) => { try { take(JSON.parse(m.data)) } catch { /* 忽略坏消息 */ } }
      ws.onclose = (e) => {
        setOnline(false); clearInterval(beat)
        if (!live) return
        if (e.code === 4403) { setErr(Object.assign(new Error('链接无效或已被移出座位'), { status: 403 })); return }
        if (!poll) poll = setInterval(load, 3000)
        retry = setTimeout(connect, delay)
        delay = Math.min(delay * 2, 15000)
      }
    }
    load().then(connect)
    return () => { live = false; clearInterval(poll); clearTimeout(retry); clearInterval(beat); ws?.close() }
  }, [getUrl.url, wsPath]) // eslint-disable-line react-hooks/exhaustive-deps

  return [view, (d) => { if (d.now) skew.current = d.now * 1000 - Date.now(); setView(d) }, online, err, skew]
}

// 时钟投票：此刻指针走到 order 的第几个（-1 = 还没开始；>= order.length = 走完）
export function clockIndex(vote, skew) {
  if (!vote || vote.started_at == null) return -1
  const t = (Date.now() + skew) / 1000 - vote.started_at
  return Math.floor(t / vote.interval)
}

// 每 100ms 重绘一次（投票指针动画用）
export function useTicker(on) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => set((x) => x + 1), 100)
    return () => clearInterval(t)
  }, [on])
}

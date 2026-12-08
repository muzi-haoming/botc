// 后端无状态调用与本地持久化（localStorage）
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 隐私模式 */ } },
}

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function clientId() {
  let id = store.get('botc_client_id')
  if (!id) { id = uid(); store.set('botc_client_id', id) }
  return id
}

export function gameId() {
  let id = store.get('botc_game_id')
  if (!id) { id = uid(); store.set('botc_game_id', id) }
  return id
}

export function resetGameId() {
  const id = uid()
  store.set('botc_game_id', id)
  return id
}

export const loadEvents = () => store.get('botc_events') || []
export const saveEvents = (evs) => store.set('botc_events', evs)
export const loadIntent = () => store.get('botc_intent') || { kind: 'balance' }
export const saveIntent = (it) => store.set('botc_intent', it)

export async function req(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    const e = new Error(typeof data.detail === 'string' ? data.detail : `请求失败（${r.status}）`)
    e.status = r.status
    throw e
  }
  return data
}

// 异步静默遥测：写入数据湖，失败完全忽略，绝不打断对局
export function telemetry(path, body) {
  try {
    fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, client_id: clientId(), game_id: gameId() }),
      keepalive: true,
    }).catch(() => {})
  } catch { /* 忽略 */ }
}

export { store }

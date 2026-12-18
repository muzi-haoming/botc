// 后端无状态调用与本地多房间持久化（localStorage）
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 隐私模式 */ } },
}

const ROOMS_KEY = 'botc_v1_rooms'
const MAX_LOCAL_ROOMS = 30
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function genRoomId(existingIds) {
  for (let i = 0; i < 20; i++) {
    let id = ''
    for (let j = 0; j < 6; j++) id += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]
    if (!existingIds.has(id)) return id
  }
  return uid().slice(0, 6).toUpperCase()
}

export function clientId() {
  let id = store.get('botc_client_id')
  if (!id) { id = uid(); store.set('botc_client_id', id) }
  return id
}

// 兼容迁移旧版单局 botc_events 到多房间列表
function readRoomsRaw() {
  let list = store.get(ROOMS_KEY)
  if (Array.isArray(list)) return list
  const legacy = store.get('botc_events')
  if (Array.isArray(legacy) && legacy.length > 0) {
    const id = genRoomId(new Set())
    list = [{
      id,
      gameId: store.get('botc_game_id') || uid(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      events: legacy,
      summary: { phase: 'night', day: 1, n: legacy[0]?.roles?.length || 0 },
    }]
    store.set(ROOMS_KEY, list)
    try { localStorage.removeItem('botc_events') } catch { /* 忽略 */ }
    return list
  }
  return []
}

function writeRoomsRaw(list) {
  // 超过上限时优先淘汰最老的已结束房间
  if (list.length > MAX_LOCAL_ROOMS) {
    const sorted = [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    list = sorted.slice(0, MAX_LOCAL_ROOMS)
  }
  store.set(ROOMS_KEY, list)
}

export function listRooms() {
  return readRoomsRaw().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}

export function getRoom(id) {
  if (!id) return null
  return readRoomsRaw().find((r) => r.id === id.toUpperCase()) || null
}

export function createRoom() {
  const list = readRoomsRaw()
  const id = genRoomId(new Set(list.map((r) => r.id)))
  const room = {
    id,
    gameId: uid(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    events: [],
    summary: { phase: 'setup', day: 0, n: 0, winner: null },
  }
  writeRoomsRaw([room, ...list])
  return room
}

export function saveRoomState(id, state) {
  const rid = (id || '').toUpperCase()
  const list = readRoomsRaw()
  const idx = list.findIndex((r) => r.id === rid)
  const summary = {
    edition: state?.edition || 'tb',
    phase: state?.phase || 'setup',
    day: state?.day || 0,
    n: state?.n || 0,
    alive: state?.alive?.length || 0,
    winner: state?.winner || null,
  }
  const events = state?.events || []
  if (idx >= 0) {
    list[idx] = { ...list[idx], updatedAt: Date.now(), events, summary }
  } else {
    list.unshift({ id: rid, gameId: uid(), createdAt: Date.now(), updatedAt: Date.now(), events, summary })
  }
  writeRoomsRaw(list)
}

export function resetRoomGame(id) {
  const rid = (id || '').toUpperCase()
  const list = readRoomsRaw()
  const idx = list.findIndex((r) => r.id === rid)
  const nextGameId = uid()
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      gameId: nextGameId,
      updatedAt: Date.now(),
      events: [],
      summary: { phase: 'setup', day: 0, n: 0, winner: null },
    }
    writeRoomsRaw(list)
  }
  return nextGameId
}

export function deleteRoom(id) {
  const rid = (id || '').toUpperCase()
  writeRoomsRaw(readRoomsRaw().filter((r) => r.id !== rid))
}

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
export function telemetry(path, body, gid = '') {
  try {
    fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, client_id: clientId(), game_id: gid || body.game_id || '' }),
      keepalive: true,
    }).catch(() => {})
  } catch { /* 忽略 */ }
}

export { store }

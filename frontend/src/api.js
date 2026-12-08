// 后端调用。每个房间一个说书人令牌，存在浏览器里（链接里的 ?k= 优先）。
let room = null
let token = null

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 隐私模式 */ } },
}
export { store }

// 我创建过的房间（首页“继续”用）
export function myRooms() { return store.get('botc_rooms') || [] }
export function rememberRoom(id, tok) {
  store.set('botc_rooms', [{ id, token: tok, at: Date.now() }, ...myRooms().filter((r) => r.id !== id)].slice(0, 8))
}

export function openRoom(id, fromUrl) {
  room = id
  token = fromUrl || myRooms().find((r) => r.id === id)?.token || null
  if (fromUrl) rememberRoom(id, fromUrl)
  if (!token) throw new Error('没有这个房间的说书人令牌：请用说书人链接打开')
  return token
}
export const stToken = () => token

// 这台设备在某个房间占的座位。一台设备可以占多个座位（一个人开多个窗口测试，或者几个人共用一台平板），
// 所以按座位号分别存令牌：{ seats: {座位: 令牌}, last: 最近一次的座位 }。兼容旧格式 {seat, token}。
function seatRec(id) {
  const v = store.get(`botc_seat_${id}`)
  if (!v) return { seats: {}, last: null }
  if (v.seat) return { seats: { [v.seat]: v.token }, last: v.seat }
  return { seats: v.seats || {}, last: v.last ?? null }
}
export const seatsIn = (id) => Object.entries(seatRec(id).seats).map(([seat, token]) => ({ seat: +seat, token })).sort((a, b) => a.seat - b.seat)
export const tokenFor = (id, seat) => seatRec(id).seats[seat] || null
export function mySeat(id) {
  const r = seatRec(id)
  return r.last != null && r.seats[r.last] ? { seat: r.last, token: r.seats[r.last] } : seatsIn(id)[0] || null
}
// v = {seat, token} 记下一个座位；v = null 忘掉这个房间的全部座位
export function saveSeat(id, v) {
  if (!v) return store.set(`botc_seat_${id}`, null)
  const r = seatRec(id)
  store.set(`botc_seat_${id}`, { seats: { ...r.seats, [v.seat]: v.token }, last: v.seat })
}
export function forgetSeat(id, seat) {
  const r = seatRec(id)
  delete r.seats[seat]
  store.set(`botc_seat_${id}`, Object.keys(r.seats).length ? { seats: r.seats, last: r.last === seat ? null : r.last } : null)
}

// 我在各个房间占过的座位（首页“回到座位”用）
export function mySeats() {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith('botc_seat_'))
      .flatMap((k) => seatsIn(k.slice(10)).map((x) => ({ room: k.slice(10), ...x })))
  } catch { return [] }
}
export function forgetRoom(id) {
  store.set('botc_rooms', myRooms().filter((r) => r.id !== id))
}

async function req(path, body, headers = {}) {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...headers },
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
export { req }

// 说书人接口：组件里写 /api/st/xxx，这里换成当前房间的地址
export function api(path, body) {
  return req(path.replace(/^\/api\/st\//, `/api/r/${room}/st/`), body, { 'x-token': token || '' })
}

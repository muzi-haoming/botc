import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { seatName } from './util.js'
import { CloseBtn, Modal } from './ui.jsx'

// 邀请：线上发房间链接（玩家自己选座）；线下也可以扫每个座位的码直接进。说书人链接给平板用。
export default function Links({ s, close }) {
  // 开发服务器或用 127.0.0.1/localhost 打开时，二维码要指向局域网地址，否则手机扫了打不开
  const local = location.port === '5173' || ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  const base = local ? s.host : location.origin
  const invite = base + s.join
  const open = s.phase === 'setup' // 开局后不能再自己选座，邀请链接就不显示了
  const items = [...(open ? [['邀请玩家（自己选座）', invite, 'join']] : []), ['说书人（换设备用）', `${base}/#/r/${s.room}/st?k=${s.st_token}`, 'st'],
    ...Object.entries(s.links || {}).map(([x, l]) => [seatName(s.names, +x), base + l, ''])]
  const [qr, setQr] = useState({})
  const [show, setShow] = useState(null)
  const [copied, setCopied] = useState(null)
  useEffect(() => {
    let live = true
    Promise.all(items.map(([, url]) => QRCode.toDataURL(url, { margin: 1, width: 360 }))).then((imgs) =>
      live && setQr(Object.fromEntries(items.map(([, url], i) => [url, imgs[i]])))).catch(() => {})
    return () => { live = false }
  }, [s.st_token, JSON.stringify(s.links), invite]) // eslint-disable-line react-hooks/exhaustive-deps
  // 局域网里用 http 打开时浏览器不给剪贴板权限：退回到选中文本的老办法
  const copy = async (url) => {
    try { await navigator.clipboard.writeText(url) } catch {
      const t = Object.assign(document.createElement('textarea'), { value: url })
      document.body.append(t); t.select(); document.execCommand('copy'); t.remove()
    }
    setCopied(url); setTimeout(() => setCopied(null), 1500)
  }

  return (
    <Modal close={show ? () => setShow(null) : close} wide label="邀请与链接">
        <div className="row between">
          <h2>房间 <span className="room-big">{s.room}</span></h2>
          <CloseBtn close={close} />
        </div>
        <p className="muted">
          {s.phase === 'setup'
            ? '把邀请链接发到群里，玩家打开后自己选座、填昵称。面对面玩也可以让大家扫下面的码。'
            : '已经开局，玩家不能再自己选座：谁换了设备或者丢了页面，把他那个座位的链接单独发给他。座位链接能看到那个座位的身份，不要发到群里。'}
        </p>
        {open && <div className="row wrap">
          <input className="wide grow" readOnly value={invite} onFocus={(e) => e.target.select()} aria-label="邀请链接" />
          <button className="primary" onClick={() => copy(invite)}>{copied === invite ? '已复制' : '复制邀请链接'}</button>
        </div>}
        {show && (
          <div className="qr-big" onClick={() => setShow(null)}>
            <img src={qr[show[1]]} alt="" /><b>{show[0]}</b>
          </div>
        )}
        <div className="qr-grid">
          {items.map(([label, url, kind]) => (
            <div key={url} className={'qr ' + kind} onClick={() => setShow([label, url])}>
              {qr[url] ? <img src={qr[url]} alt={`${label} 二维码`} /> : <div className="qr-ph" />}
              <b>{label}</b>
              <button className="ghost small" onClick={(e) => { e.stopPropagation(); copy(url) }}>{copied === url ? '已复制' : '复制链接'}</button>
            </div>
          ))}
        </div>
    </Modal>
  )
}

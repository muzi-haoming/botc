import { useEffect, useRef, useState } from 'react'
import Icon, { Logo } from './Icon.jsx'

// 整页状态：载入中 / 出错（带下一步能做什么）
export function Splash({ title, children, loading }) {
  return (
    <div className="splash" role={loading ? 'status' : 'alert'}>
      <Logo size={44} />
      {loading ? <div className="spinner" aria-label="载入中" /> : <h2>{title}</h2>}
      {children && <div className="splash-body">{children}</div>}
    </div>
  )
}

// 弹层：点背景或按 Esc 关闭，打开时焦点移进来，关闭后还给原来的按钮
export function Modal({ close, label, wide, center, className = '', children }) {
  const ref = useRef(null)
  const closeRef = useRef(close)
  closeRef.current = close // close 可能随状态变（比如先关放大的二维码），键盘事件里总是用最新的
  useEffect(() => {
    const prev = document.activeElement
    ref.current?.focus()
    const key = (e) => { if (e.key === 'Escape' && closeRef.current) closeRef.current() }
    addEventListener('keydown', key)
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', key); document.body.style.overflow = ''; prev?.focus?.() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={'modal' + (center ? ' center-modal' : '')} onClick={close}>
      <div ref={ref} tabIndex={-1} className={'sheet ' + (wide ? 'wide ' : '') + className} onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  )
}

export function CloseBtn({ close }) {
  return <button className="ghost icon-btn" onClick={close} aria-label="关闭"><Icon name="x" /></button>
}

// 昼夜交替的过场，同时把当前是白天还是夜晚写到 <html data-phase>，背景和配色跟着换
export function PhaseCurtain({ phase, day }) {
  const now = phase === 'day' ? 'day' : 'night'
  const live = phase === 'day' || phase === 'night'
  const prev = useRef(null)
  const [show, setShow] = useState(null)
  useEffect(() => {
    document.documentElement.dataset.phase = now
    return () => { delete document.documentElement.dataset.phase }
  }, [now])
  useEffect(() => {
    const was = prev.current
    prev.current = live ? `${now}${day}` : null
    if (!live || !was || was === `${now}${day}`) return // 刚打开页面、开局前、结束后都不放
    setShow({ now, day })
    const t = setTimeout(() => setShow(null), 2600)
    return () => clearTimeout(t)
  }, [now, day, live])
  if (!show) return null
  return (
    <div className={'curtain ' + show.now} role="status" key={show.now + show.day}>
      <Icon name={show.now === 'day' ? 'sun' : 'moon'} size={64} className="orb" />
      <h2>第 {show.day} {show.now === 'day' ? '天' : '夜'}</h2>
      <p>{show.now === 'day' ? '天亮了' : '夜幕降临'}</p>
    </div>
  )
}

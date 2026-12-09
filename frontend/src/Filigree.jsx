import cornerImg from './assets/art/filigree_tl.png'

// 高精透明 PNG：维多利亚鎏金卷草藤蔓四角装饰（真 Alpha 透明通道，零黑边不遮挡）
export function CornerFiligree() {
  return (
    <span className="filigree" aria-hidden="true">
      <img className="tl" src={cornerImg} alt="" draggable="false" />
      <img className="tr" src={cornerImg} alt="" draggable="false" />
      <img className="bl" src={cornerImg} alt="" draggable="false" />
      <img className="br" src={cornerImg} alt="" draggable="false" />
    </span>
  )
}

export function OrnamentDivider() {
  return (
    <div className="orn-div" aria-hidden="true">
      <span />
      <svg viewBox="0 0 36 14" width="36" height="14" fill="none">
        <path d="M2 7h9M25 7h9" stroke="currentColor" strokeWidth="1" strokeOpacity="0.65" />
        <path d="M18 1.5 23.5 7 18 12.5 12.5 7 18 1.5Z" fill="currentColor" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="18" cy="7" r="1.6" fill="currentColor" />
      </svg>
      <span />
    </div>
  )
}

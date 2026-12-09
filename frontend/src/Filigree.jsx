// 维多利亚古籍卷草藤蔓四角花纹与标题菱形分隔饰

const CORNER_SVG = (
  <svg viewBox="0 0 44 44" fill="none" aria-hidden="true">
    <path
      d="M3 41V13C3 7.5 7.5 3 13 3H41"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeOpacity="0.82"
    />
    <path
      d="M7 33V14C7 10.1 10.1 7 14 7H33"
      stroke="currentColor"
      strokeWidth="0.9"
      strokeOpacity="0.45"
    />
    <path
      d="M3 20c4.5 0 7-2.5 7-6 0-2.5-2-4-4-4-2 0-3 1.5-3 3"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <path
      d="M20 3c0 4.5-2.5 7-6 7-2.5 0-4-2-4-4 0-2 1.5-3 3-3"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <circle cx="14" cy="14" r="2" fill="currentColor" fillOpacity="0.75" />
    <path d="M19 19l4-4M14 23l-3 3M23 14l3-3" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" strokeLinecap="round" />
  </svg>
)

export function CornerFiligree() {
  return (
    <span className="filigree" aria-hidden="true">
      <i className="tl">{CORNER_SVG}</i>
      <i className="tr">{CORNER_SVG}</i>
      <i className="bl">{CORNER_SVG}</i>
      <i className="br">{CORNER_SVG}</i>
    </span>
  )
}

export function OrnamentDivider() {
  return (
    <div className="orn-div" aria-hidden="true">
      <span />
      <svg viewBox="0 0 36 14" width="36" height="14" fill="none">
        <path d="M2 7h9M25 7h9" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
        <path d="M18 1.5 23.5 7 18 12.5 12.5 7 18 1.5Z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="18" cy="7" r="1.6" fill="currentColor" />
      </svg>
      <span />
    </div>
  )
}

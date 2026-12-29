import { useEffect, useState } from 'react'
import { createRoom, deleteRoom, listRooms } from './api.js'
import Icon, { Logo } from './Icon.jsx'
import Companion from './Companion.jsx'
import Astrolabe from './Astrolabe.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import FeedbackModal from './FeedbackModal.jsx'
import tokenBlue from './assets/art/token_blue.jpg'
import tokenRed from './assets/art/token_red.jpg'
import { EDITION_CN, isEvil, teamOf } from './util.js'

const STEPS = [
  ['快速开局', '创建房间并一键发牌，用全屏亮屏卡片依次向玩家展示身份，30 秒即可进入第一夜。'],
  ['昼夜清晰引导', '按流程逐步提示当前行动，复杂状态与胜负自动维护，操作失误随时单步撤销。'],
  ['AI 局势参谋', '夜晚拿不准该给什么信息时，只需说出你的主持意图，一键获得贴合局势的合规方案。'],
]

const HELPS = [
  ['专为线下打造', '无需玩家扫码或安装应用，说书人一台平板或手机即可主持全场，全屏展示卡彻底遮挡魔典。'],
  ['多房间随时开局', '支持同时创建与保存多个独立房间，已结束的对局自动留档复盘，随时新开下一局不覆盖。'],
  ['让每局更有悬念', 'AI 助手结合当前场上节奏与说书人意图提供信息建议，帮你把控好人阵营的推理体验。'],
  ['免注册，打开即用', '零门槛直接开局，对局进度自动保存在本地浏览器，切屏、锁屏或刷新都不会丢失。'],
]

const DEMO_ROLES = [
  'washerwoman', 'empath', 'fortune_teller', 'monk',
  'drunk', 'recluse', 'poisoner', 'imp',
]

function seatPos(i, n, rx = 40.5, ry = 40.5) {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2
  const nx = Math.cos(a)
  const ny = Math.sin(a)
  return {
    left: `${50 + rx * nx}%`,
    top: `${50 + ry * ny}%`,
    '--nx': nx.toFixed(4),
    '--ny': ny.toFixed(4),
  }
}

const ago = (t) => {
  const m = Math.max(0, (Date.now() - (t || Date.now())) / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${Math.floor(m)} 分钟前`
  if (m < 1440) return `${Math.floor(m / 60)} 小时前`
  return `${Math.floor(m / 1440)} 天前`
}

function roomStatus(r) {
  const sm = r.summary || {}
  const ed = sm.edition && EDITION_CN[sm.edition] ? `${EDITION_CN[sm.edition]} · ` : ''
  if (sm.phase === 'over') return `${ed}${sm.n || ''}人 · ${sm.winner === 'good' ? '好人胜' : '邪恶胜'}`
  if (sm.phase === 'night') return `${ed}${sm.n}人 · 第 ${sm.day} 夜`
  if (sm.phase === 'day') return `${ed}${sm.n}人 · 第 ${sm.day} 天`
  return '准备开局'
}

export default function Home({ meta }) {
  const [rooms, setRooms] = useState(listRooms)
  const [fbOpen, setFbOpen] = useState(false)
  useEffect(() => {
    document.documentElement.dataset.theme = 'night'
    document.title = 'TaTa · 钟楼魔典 · 血染钟楼线下电子魔典'
    setRooms(listRooms())
  }, [])

  function newRoom() {
    const r = createRoom()
    location.hash = `#/room/${r.id}`
  }

  function removeRoom(id) {
    deleteRoom(id)
    setRooms(listRooms())
  }

  const latest = rooms[0]

  return (
    <div className="home">
      <header className="home-top">
        <span className="brand"><Logo size={24} />TaTa · 钟楼魔典</span>
        <div className="home-top-actions">
          <button className="ghost small" onClick={() => setFbOpen(true)}>意见反馈</button>
          <button className="ghost small" onClick={newRoom}>新建房间</button>
        </div>
      </header>

      <main>
        <section className="hero ornate-box home-frame">
          <CornerFiligree />
          <div className="hero-text">
            <div className="eyebrow home-eyebrow">BLOOD ON THE CLOCKTOWER · GRIMOIRE</div>
            <h1>钟声一响，<br />全镇闭眼</h1>
            <OrnamentDivider />
            <p className="omen">专为线下《血染钟楼》打造的智能电子魔典。</p>
            <p className="lede">
              无需注册，也不用玩家扫码。说书人只需一台平板或手机，就能清晰控场、自动结算规则，并在关键夜晚获得 AI 信息建议。
            </p>
            <div className="hero-actions">
              <button className="primary big" onClick={newRoom}>新建房间 · 开始带局</button>
              {latest && (
                <a className="btn ghost big" href={`#/room/${latest.id}`}>继续房间 {latest.id}</a>
              )}
            </div>

            {rooms.length > 0 && (
              <div className="room-list">
                <div className="room-list-head">我的房间（{rooms.length}）</div>
                <ul>
                  {rooms.slice(0, 6).map((r) => (
                    <li key={r.id}>
                      <a href={`#/room/${r.id}`}>
                        <b className="room-big">{r.id}</b>
                        <span className="room-st">{roomStatus(r)}</span>
                        <span className="room-time">{ago(r.updatedAt)}</span>
                      </a>
                      <button className="ghost icon-btn" title="删除此房间" aria-label={`删除房间 ${r.id}`}
                        onClick={() => removeRoom(r.id)}><Icon name="x" size={14} /></button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <GrimoireDemo meta={meta} />
        </section>

        <section className="band">
          <div className="band-head">
            <h2>三步轻松带完一局</h2>
            <OrnamentDivider />
          </div>
          <ol className="steps">
            {STEPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}
          </ol>
        </section>

        <section className="band">
          <div className="band-head">
            <h2>为什么选择钟楼魔典</h2>
            <OrnamentDivider />
          </div>
          <dl className="helps">
            {HELPS.map(([t, d]) => <div key={t} className="help-card"><dt>{t}</dt><dd>{d}</dd></div>)}
          </dl>
        </section>
      </main>

      <footer className="home-foot">
        <p>非官方玩家自制工具，现已完整支持《暗流涌动》《黯月初升》《梦殒春宵》三大官方剧本（5–15 人）。《血染钟楼》版权归 The Pandemonium Institute 所有。</p>
        <p className="muted small">
          对局与推荐记录将匿名保存，用于持续改进 AI 说书人助手 ·{' '}
          <button type="button" className="link-btn" onClick={() => setFbOpen(true)}>刚上线欢迎挑刺，点这里提 Bug 或建议</button>
        </p>
        <p className="icp-line">
          <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">京ICP备2026094465号-1</a>
        </p>
      </footer>
      {fbOpen && <FeedbackModal close={() => setFbOpen(false)} page="home" />}
    </div>
  )
}

// 首页右侧：昼夜轮播展示（夜晚新月 ↔ 白天太阳丝滑切换 + 鎏金指针顺时针旋转）
const PHASES = [
  { phase: 'night', text: '夜幕降临 · 按顺序引导行动' },
  { phase: 'night', text: 'AI 信息参谋 · 一键生成合规方案' },
  { phase: 'day', text: '天亮了 · 自由讨论与计票' },
]
function GrimoireDemo({ meta }) {
  const n = DEMO_ROLES.length
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (still) return
    const id = setInterval(() => setStep((x) => x + 1), 2400)
    return () => clearInterval(id)
  }, [still])
  const activeIdx = step % n
  const handAngle = (step / n) * 360
  const cur = PHASES[Math.floor(step / 2) % PHASES.length]
  return (
    <div className="demo" aria-hidden="true">
      <div className="ring">
        <Astrolabe phase={cur.phase} angle={handAngle} />
        {DEMO_ROLES.map((r, i) => {
          const pos = seatPos(i, n)
          const t = teamOf(meta, r)
          const tok = isEvil(meta, r) ? tokenRed : tokenBlue
          const actor = i === activeIdx
          return (
            <div key={r} className={'seat medallion small ' + t + (actor ? ' actor' : '')}
              style={{ ...pos, '--tok-img': `url(${tok})` }}>
              <span className="num">{i + 1}</span>
              <Companion role={r} size={46} />
            </div>
          )
        })}
      </div>
      <div className="demo-caption">{cur.text}</div>
    </div>
  )
}

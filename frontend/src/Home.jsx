import { useEffect, useState } from 'react'
import { loadEvents, resetGameId, saveEvents } from './api.js'
import { Logo } from './Icon.jsx'
import Companion from './Companion.jsx'
import Astrolabe from './Astrolabe.jsx'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import tokenBlue from './assets/art/token_blue.jpg'
import tokenRed from './assets/art/token_red.jpg'
import { isEvil, teamOf } from './util.js'

const STEPS = [
  ['快速开局', '选好人数一键发牌，用全屏亮屏卡片依次向玩家展示身份，30 秒即可进入第一夜。'],
  ['昼夜清晰引导', '按流程逐步提示当前行动，复杂状态与胜负自动维护，操作失误随时单步撤销。'],
  ['AI 局势参谋', '夜晚拿不准该给什么信息时，只需说出你的主持意图，一键获得贴合局势的合规方案。'],
]

const HELPS = [
  ['专为线下打造', '无需玩家扫码或安装应用，说书人一台平板或手机即可主持全场，全屏展示卡彻底遮挡魔典。'],
  ['省心不出错', '自动追踪身份变化、状态标记与投票结果，把繁琐的记忆负担交给系统，专注营造牌桌氛围。'],
  ['让每局更有悬念', 'AI 助手结合当前场上节奏与说书人意图提供信息建议，帮你把控好人阵营的推理体验。'],
  ['免注册，打开即用', '零门槛直接开局，对局进度自动保存在本地浏览器，切屏、锁屏或刷新都不会丢失。'],
]

const DEMO_ROLES = [
  'washerwoman', 'empath', 'fortune_teller', 'monk',
  'drunk', 'recluse', 'poisoner', 'imp',
]

function seatPos(i, n, rx = 41.5, ry = 41.5) {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2
  return { left: `${50 + rx * Math.cos(a)}%`, top: `${50 + ry * Math.sin(a)}%` }
}

export default function Home({ meta }) {
  const [hasGame, setHasGame] = useState(() => loadEvents().length > 0)
  useEffect(() => {
    document.documentElement.dataset.theme = 'night'
    document.title = '钟楼魔典 · 血染钟楼线下电子魔典'
  }, [])

  function startNew() {
    saveEvents([])
    resetGameId()
    setHasGame(false)
    location.hash = '#/play'
  }

  return (
    <div className="home">
      <header className="home-top">
        <span className="brand"><Logo size={26} />钟楼魔典</span>
        <a className="btn ghost small" href="#/play">{hasGame ? '继续对局' : '进入魔典'}</a>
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
              {hasGame ? (
                <>
                  <a className="btn primary big" href="#/play">继续当前对局</a>
                  <button className="ghost big" onClick={startNew}>新开一局</button>
                </>
              ) : (
                <a className="btn primary big" href="#/play">开始带局</a>
              )}
            </div>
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
        <p>非官方玩家自制工具，当前支持《暗流涌动》剧本（5–15 人）。《血染钟楼》版权归 The Pandemonium Institute 所有。</p>
        <p className="muted small">对局与推荐记录将匿名保存，用于持续改进 AI 说书人助手。</p>
      </footer>
    </div>
  )
}

// 首页右侧：高精美术黄铜天文钟盘 + 真实金属令牌演示（中央完整露出雕花新月齿轮）
const PHASES = ['夜幕降临 · 按顺序引导行动', 'AI 信息参谋 · 一键生成合规方案', '天亮了 · 自由讨论与计票']
function GrimoireDemo({ meta }) {
  const n = DEMO_ROLES.length
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (still) return
    const id = setInterval(() => setStep((x) => x + 1), 2200)
    return () => clearInterval(id)
  }, [still])
  const activeIdx = step % n
  const handAngle = (step / n) * 360
  return (
    <div className="demo" aria-hidden="true">
      <div className="ring">
        <Astrolabe angle={handAngle} />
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
      <div className="demo-caption">{PHASES[activeIdx % PHASES.length]}</div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { loadEvents, resetGameId, saveEvents } from './api.js'
import Icon, { Logo } from './Icon.jsx'
import Companion from './Companion.jsx'
import { cn, TEAM_CN, teamOf } from './util.js'

const STEPS = [
  ['选人，发牌', '选择 5 到 15 人局，一键随机发牌或手动微调，自动校验阵营配置、酒鬼与红鲱鱼。'],
  ['亮屏发身份', '点击「逐个发身份」，全屏大字卡片依次亮给玩家看。酒鬼自动显示假镇民，绝不泄密。'],
  ['夜晚引导与 AI 参谋', '按夜晚顺序逐步推进，投毒、保护、刀人、传位自动结算；拿不准假信息时让 AI 一键给方案。'],
  ['白天计票与复盘', '在圆盘上点选提名、公开开枪与计票，自动记录活人票与死者票，结束自动展示原始身份复盘。'],
]

const HELPS = [
  ['规则自动结算', '醉酒与中毒、僧侣保护、士兵免疫、红唇女郎接任、圣徒与贞洁者全部按规则自动算好；规则写明由说书人决定的地方才来问你，每步均可撤销。'],
  ['AI 说书人军师', '输入意图（平衡 / 诬陷 / 保护恶魔 / 给甜头）和场上局势备注，DeepSeek-V3 生成 1 套最佳整晚信息方案，规则层自动修正非法项，支持一键换一套或微调。'],
  ['专为线下打磨', '无需玩家扫码、无需注册登录。全屏纯黑亮屏展示卡彻底遮住魔典，切后台自动遮罩，顶部一键防偷看。'],
  ['打开即用，断网不卡', '对局实时存在本地浏览器，刷新或锁屏都不丢；即使桌游店信号不好，本地规则引擎依然能兜底生成合法信息。'],
]

const DEMO_ROLES = [
  'washerwoman', 'empath', 'fortune_teller', 'monk',
  'drunk', 'recluse', 'poisoner', 'imp',
]

function seatPos(i, n, rx = 43, ry = 43) {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2
  return { left: `${50 + rx * Math.cos(a)}%`, top: `${50 + ry * Math.sin(a)}%` }
}

export default function Home({ meta }) {
  const [hasGame, setHasGame] = useState(() => loadEvents().length > 0)
  useEffect(() => {
    document.documentElement.dataset.theme = 'night'
    document.title = '钟楼魔典 · 血染钟楼线下说书人助手'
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
        <div className="row">
          <a href="#roles">角色图鉴</a>
          <a href="#/play">{hasGame ? '继续对局' : '进入魔典'}</a>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>钟声一响，<br />全镇闭眼</h1>
            <p className="omen">夜幕落下，有人醒来，有人再也没有醒来。</p>
            <p className="lede">
              专为线下《血染钟楼·暗流涌动》打造的电子魔典与 AI 说书人助手。
              免注册、不用玩家扫码，一台平板或手机就能流畅主持 5 到 15 人局。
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
              <a className="btn ghost" href="#roles">查看 22 个角色</a>
            </div>
          </div>
          <GrimoireDemo meta={meta} />
        </section>

        <section className="band">
          <h2>一局怎么进行</h2>
          <ol className="steps">
            {STEPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}
          </ol>
        </section>

        <section className="band">
          <h2>说书人省下的事</h2>
          <dl className="helps">
            {HELPS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}
          </dl>
        </section>

        <section className="band" id="roles">
          <h2>暗流涌动的 {Object.keys(meta.roles).length} 个角色</h2>
          <div className="almanac">
            {Object.entries(meta.teams).map(([t, rs]) => (
              <div key={t} className={'team ' + t}>
                <h3>{TEAM_CN[t]}<span>{rs.length}</span></h3>
                <dl>
                  {rs.map((x) => (
                    <div key={x}>
                      <Companion still role={x} team={t} size={46} className="calm" />
                      <dt>{meta.roles[x].cn}</dt>
                      <dd>{meta.roles[x].ability}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="home-foot">
        <p>非官方玩家自制工具。《血染钟楼》（Blood on the Clocktower）及其角色版权归 The Pandemonium Institute 所有。</p>
        <p className="muted small">对局与推荐记录将匿名保存，用于持续改进 AI 说书人助手。</p>
      </footer>
    </div>
  )
}

// 首页右侧：动态夜晚唤醒演示圆盘
const ORDER = [6, 0, 1, 2, 7]
function GrimoireDemo({ meta }) {
  const n = DEMO_ROLES.length
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (still) return
    const id = setInterval(() => setStep((x) => (x + 1) % ORDER.length), 2200)
    return () => clearInterval(id)
  }, [still])
  const activeIdx = ORDER[step]
  const activeRole = DEMO_ROLES[activeIdx]
  return (
    <div className="demo" aria-hidden="true">
      <div className="dial" />
      <div className="ring">
        <div className="center">
          <Icon name="moon" size={28} className="moon" />
          <div className="big">{activeIdx + 1}号 · {cn(meta, activeRole)}</div>
          <div className="muted">第 1 夜 · 逐步引导</div>
        </div>
        {DEMO_ROLES.map((r, i) => {
          const { left, top } = seatPos(i, n)
          const t = teamOf(meta, r)
          const actor = i === activeIdx
          return (
            <div key={r} className={'seat small ' + t + (actor ? ' actor' : '')} style={{ left, top }}>
              <span className="num">{i + 1}</span>
              <Companion still role={r} team={t} mood={actor ? 'awake' : 'idle'} className={actor ? '' : 'calm'} size={44} />
              <span className="role">{cn(meta, r)}</span>
              {i === 1 && <span className="marks"><i className="poison">毒</i></span>}
              {r === 'drunk' && <span className="marks"><i className="drunk">醉</i></span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

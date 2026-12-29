import { useState } from 'react'
import { clientId, req } from './api.js'
import { cn, getEd, seatName, TEAM_CN } from './util.js'
import Icon from './Icon.jsx'
import Companion, { ST_LINES } from './Companion.jsx'

export default function DayPanel({ meta, s, gid, sel, setSel, mode, setMode, send, busy, onShow }) {
  const [spyTf, setSpyTf] = useState(false)
  const [recDemon, setRecDemon] = useState(false)
  const [pacifistSave, setPacifistSave] = useState(false)

  const findHolder = (targetRole) => {
    const direct = Object.entries(s.roles).find(([x, r]) => r === targetRole && s.alive.includes(+x))?.[0]
    if (direct) return direct
    if (s.philosopher_as === targetRole) {
      return Object.entries(s.roles).find(([x, r]) => r === 'philosopher' && s.alive.includes(+x))?.[0] || ''
    }
    return ''
  }
  const hasActiveRole = (targetRole) => Boolean(findHolder(targetRole))

  const [gossipBy, setGossipBy] = useState(() => findHolder('gossip'))
  const [gossipStmt, setGossipStmt] = useState('')
  const [gossipTrue, setGossipTrue] = useState(false)

  const [savantBy, setSavantBy] = useState(() => findHolder('savant'))
  const [savantText, setSavantText] = useState('')
  const [savantIntent, setSavantIntent] = useState('balance')
  const [savantAi, setSavantAi] = useState(null)
  const [savantHistory, setSavantHistory] = useState([])
  const [savantPickA, setSavantPickA] = useState('')
  const [savantPickB, setSavantPickB] = useState('')
  const [savantBusy, setSavantBusy] = useState(false)
  const [savantErr, setSavantErr] = useState(null)

  const [artistBy, setArtistBy] = useState(() => findHolder('artist'))
  const [artistQ, setArtistQ] = useState('')
  const [artistAns, setArtistAns] = useState('是')

  const [jugBy, setJugBy] = useState(() => findHolder('juggler'))
  const [jugList, setJugList] = useState([{ seat: '', role: '' }])

  const [deadBy, setDeadBy] = useState('')
  const [deadTarget, setDeadTarget] = useState('')

  const ed = s.edition || 'tb'
  const edTeams = getEd(meta, ed).teams
  const need = Math.ceil(s.alive.length / 2)
  const votes = Object.entries(s.votes || {}).map(([x, v]) => [+x, v]).sort((a, b) => b[1] - a[1])
  const top = votes[0]?.[1] || 0
  const leaders = votes.filter(([, v]) => v === top)
  const willExecute = !s.day_closed && top >= need && leaders.length === 1 ? leaders[0][0] : null
  const name = (x) => seatName(s.names, x)
  const seats = Array.from({ length: s.n }, (_, i) => i + 1)
  const deadSeats = seats.filter((x) => !s.alive.includes(x))

  const hasAlivePacifist = ed === 'bmr' && s.alive.some((x) => s.roles[x] === 'pacifist')
  const willExecGood = willExecute != null && (s.alignments?.[willExecute] || 'good') !== 'evil'

  if (s.current != null) {
    return (
      <div className="step">
        <div className="card">
          <div className="st-buddy">
            <Companion role="storyteller" mood="awake" size={66} lines={ST_LINES} say="在圆盘上点选举手的玩家。" />
            <div><div className="eyebrow">第 {s.day} 天 · 计票</div><h2>对 {name(s.current)} 投票</h2></div>
          </div>
          <p className="muted">处决至少需要 {need} 票，且高于今天其他被提名者。死者举手会消耗死者票。</p>
          <p className="big-count">{sel.length} 票{sel.length >= need ? ' · 够处决线' : ''}</p>
          <div className="row wrap">
            <button className="ghost" onClick={() => setSel([...s.alive, ...s.ghost])}>全选可投票者</button>
            <button className="ghost" onClick={() => setSel([])}>清空</button>
          </div>
          <button className="primary" disabled={busy} onClick={() => send({ t: 'vote', target: s.current, voters: sel })}>确认投票结果</button>
        </div>
      </div>
    )
  }

  const [a, b] = sel
  const needSpy = mode === 'nominate' && b && s.alive.includes(b) && s.roles[b] === 'virgin' && !s.virgin_used && s.roles[a] === 'spy'
  const needRec = mode === 'slayer' && b && s.roles[a] === 'slayer' && !s.slayer_used && s.roles[b] === 'recluse'

  async function genSavantAi(excludeList = null) {
    const seat = +savantBy
    if (!seat) return setSavantErr('请先选择博学者座位')
    setSavantBusy(true); setSavantErr(null)
    try {
      const r = await req('/api/savant_recommend', {
        events: s.events,
        seat,
        intent: { kind: savantIntent },
        ...(excludeList?.length ? { exclude: excludeList } : {}),
        client_id: clientId(),
        game_id: gid || '',
      })
      setSavantAi(r)
      setSavantText(r.display_text || '')
      setSavantPickA(r.truth || '')
      setSavantPickB(r.lie || '')
      setSavantHistory((prev) => [...new Set([...prev, r.truth, r.lie].filter(Boolean))].slice(-8))
      if (r.error) setSavantErr(r.error)
    } catch (e) {
      setSavantErr(e.message)
    } finally {
      setSavantBusy(false)
    }
  }

  function pickFromPool(slot, text) {
    const nextA = slot === 'A' ? text : savantPickA
    const nextB = slot === 'B' ? text : savantPickB
    if (slot === 'A') setSavantPickA(text)
    else setSavantPickB(text)
    if (nextA && nextB) {
      setSavantText(`1. ${nextA}\n2. ${nextB}`)
    } else {
      setSavantText(`1. ${nextA || nextB}`)
    }
  }

  // 构建主操作区（真正在场/哲学家已夺取）vs 折叠伪装区（不在场但允许玩家假跳）
  const primaryActions = []
  const bluffActions = []
  const openAction = (id) => {
    if (id === 'slayer') { setMode('slayer'); setSel([]) }
    else if (id === 'gossip') { setGossipBy(findHolder('gossip') || String(s.alive[0] || '')); setMode('gossip') }
    else if (id === 'moonchild') {
      setDeadBy(String(s.moonchild_pending || Object.entries(s.roles).find(([x, r]) => r === 'moonchild' && !s.alive.includes(+x))?.[0] || deadSeats[0] || ''))
      setDeadTarget(''); setMode('moonchild')
    } else if (id === 'savant') { setSavantBy(findHolder('savant') || String(s.alive[0] || '')); setMode('savant') }
    else if (id === 'artist') { setArtistBy(findHolder('artist') || String(s.alive[0] || '')); setMode('artist') }
    else if (id === 'juggler') { setJugBy(findHolder('juggler') || String(s.alive[0] || '')); setMode('juggler') }
    else if (id === 'klutz') {
      setDeadBy(String(s.klutz_pending || Object.entries(s.roles).find(([x, r]) => r === 'klutz' && !s.alive.includes(+x))?.[0] || deadSeats[0] || ''))
      setDeadTarget(''); setMode('klutz')
    }
  }

  if (ed === 'tb') {
    const item = { id: 'slayer', label: '公开开枪（猎手）' }
    if (hasActiveRole('slayer') && !s.slayer_used) primaryActions.push(item)
    else bluffActions.push(item)
  } else if (ed === 'bmr') {
    const gItem = { id: 'gossip', label: '造谣声明（造谣者）' }
    if (hasActiveRole('gossip')) primaryActions.push(gItem)
    else bluffActions.push(gItem)
    if (deadSeats.length > 0) {
      const mItem = { id: 'moonchild', label: '月之子选人' }
      if (s.moonchild_pending || deadSeats.some((x) => s.roles[x] === 'moonchild')) primaryActions.push(mItem)
      else bluffActions.push(mItem)
    }
  } else if (ed === 'snv') {
    const svItem = { id: 'savant', label: '博学者拜访（含 AI & 题库）' }
    if (hasActiveRole('savant')) primaryActions.push(svItem)
    else bluffActions.push(svItem)

    if (!s.artist_used) {
      const arItem = { id: 'artist', label: '艺术家提问' }
      if (hasActiveRole('artist')) primaryActions.push(arItem)
      else bluffActions.push(arItem)
    }
    if (s.day === 1) {
      const jItem = { id: 'juggler', label: '第一天杂耍猜测' }
      if (hasActiveRole('juggler')) primaryActions.push(jItem)
      else bluffActions.push(jItem)
    }
    if (deadSeats.length > 0) {
      const kItem = { id: 'klutz', label: '呆瓜选人' }
      if (s.klutz_pending || deadSeats.some((x) => s.roles[x] === 'klutz')) primaryActions.push(kItem)
      else bluffActions.push(kItem)
    }
  }

  return (
    <div className="step">
      <div className="card">
        <div className="st-buddy">
          <Companion role="storyteller" mood="idle" size={66} lines={ST_LINES}
            say={s.day_closed ? '今天的审判结束了，准备入夜吧。' : '天亮了，让大家自由讨论。'} />
          <div><div className="eyebrow">第 {s.day} 天</div><h2>{s.day_closed ? `今天已处决 ${name(s.executed)}` : '提名与投票'}</h2></div>
        </div>

        {/* P0 修复：昨夜死亡的呆瓜 / 月之子天亮后顶部醒目必做提醒 */}
        {s.klutz_pending && !mode && (
          <div className="pending-alert">
            <span>呆瓜（{name(s.klutz_pending)}）已死亡，请先完成公开选人！</span>
            <button type="button" className="primary small" onClick={() => openAction('klutz')}>立即处理呆瓜</button>
          </div>
        )}
        {s.moonchild_pending && !mode && (
          <div className="pending-alert">
            <span>月之子（{name(s.moonchild_pending)}）已死亡，请记录他指定的存活玩家！</span>
            <button type="button" className="primary small" onClick={() => openAction('moonchild')}>立即处理月之子</button>
          </div>
        )}

        {s.mastermind_day && <p className="warn">主谋加时日生效中：今天若处决善良玩家则邪恶获胜，处决邪恶或无人处决则善良获胜！</p>}
        {s.vortox_active && !s.day_closed && <p className="warn">涡流在场提醒：今天若无人被处决，邪恶阵营将直接获胜！</p>}
        {s.witch_cursed && s.alive.length > 3 && <p className="hint">女巫诅咒：{name(s.witch_cursed)} 今天发起提名将立即死亡。</p>}
        <p className="muted">存活 {s.alive.length} 人 · 处决至少 {need} 票 · 每人每天提名一次、被提名一次</p>

        {votes.length > 0 && (
          <ul className="votes">
            {votes.map(([x, n]) => <li key={x} className={x === willExecute ? 'lead' : ''}>{name(x)}：{n} 票{x === willExecute ? ' · 将被处决' : ''}</li>)}
          </ul>
        )}

        {!mode && (
          <>
            <div className="row wrap">
              <button disabled={s.day_closed} onClick={() => { setMode('nominate'); setSel([]) }}>提名</button>
              {primaryActions.map((act) => (
                <button key={act.id} onClick={() => openAction(act.id)}>{act.label}</button>
              ))}
            </div>
            {bluffActions.length > 0 && (
              <details className="bluff-actions-fold">
                <summary>更多 / 玩家伪装技能（不在场但有人假跳时可点此记录）</summary>
                <div className="row wrap" style={{ marginTop: 8 }}>
                  {bluffActions.map((act) => (
                    <button key={act.id} type="button" className="ghost small" onClick={() => openAction(act.id)}>{act.label}</button>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        {(mode === 'nominate' || mode === 'slayer') && (
          <div className="card inner">
            <p>{mode === 'nominate' ? '先点提名者，再点被提名者：' : '先点开枪者，再点目标：'}
              <b>{a ? name(a) : '？'} → {b ? name(b) : '？'}</b></p>
            {needSpy && <label className="chk"><input type="checkbox" checked={spyTf} onChange={(e) => setSpyTf(e.target.checked)} />间谍此时登记为镇民（贞洁者会处决他）</label>}
            {needRec && <label className="chk"><input type="checkbox" checked={recDemon} onChange={(e) => setRecDemon(e.target.checked)} />陌客此时登记为恶魔（会被打死）</label>}
            <div className="row">
              <button className="primary" disabled={busy || sel.length !== 2}
                onClick={() => send(mode === 'nominate'
                  ? { t: 'nominate', by: a, target: b, spy_as_townsfolk: spyTf }
                  : { t: 'slayer', by: a, target: b, recluse_as_demon: recDemon })}>确认</button>
              <button className="ghost" onClick={() => { setMode(null); setSel([]) }}>取消</button>
            </div>
            {mode === 'nominate' && b && s.alive.includes(b) && s.roles[b] === 'virgin' && !s.virgin_used && <p className="hint">{name(b)} 是存活贞洁者，第一次被提名</p>}
            {mode === 'slayer' && a && s.roles[a] !== 'slayer' && <p className="hint">{name(a)} 不是真猎手（{cn(meta, s.roles[a])}），开枪不会有效果</p>}
          </div>
        )}

        {mode === 'gossip' && (
          <div className="card inner">
            <h4>记录公开造谣声明（造谣者）</h4>
            <label className="field"><span>发言玩家</span>
              <select value={gossipBy} onChange={(e) => setGossipBy(e.target.value)}>
                <option value="">选存活玩家</option>
                {s.alive.map((x) => <option key={x} value={x}>{name(x)}（{cn(meta, s.roles[x])}）</option>)}
              </select>
            </label>
            <label className="field"><span>公开声明内容</span>
              <input maxLength={120} placeholder="例如：3号和5号之中至少有一名邪恶玩家" value={gossipStmt} onChange={(e) => setGossipStmt(e.target.value)} />
            </label>
            <label className="chk"><input type="checkbox" checked={gossipTrue} onChange={(e) => setGossipTrue(e.target.checked)} />此声明客观为真（若是清醒造谣者，今晚将由说书人致死一人）</label>
            <div className="row">
              <button className="primary" disabled={busy || !gossipBy || !gossipStmt.trim()}
                onClick={async () => { if (await send({ t: 'gossip', by: +gossipBy, statement: gossipStmt.trim(), is_true: gossipTrue })) { setGossipStmt(''); setGossipTrue(false) } }}>确认记录</button>
              <button className="ghost" onClick={() => setMode(null)}>取消</button>
            </div>
          </div>
        )}

        {(mode === 'moonchild' || mode === 'klutz') && (
          <div className="card inner">
            <h4>{mode === 'moonchild' ? '月之子死亡选人' : '呆瓜死亡选人'}</h4>
            <div className="row wrap">
              <select value={deadBy} onChange={(e) => setDeadBy(e.target.value)}>
                <option value="">选择死亡玩家</option>
                {deadSeats.map((x) => <option key={x} value={x}>{name(x)}（{cn(meta, s.roles[x])}）</option>)}
              </select>
              <span>指定存活玩家</span>
              <select value={deadTarget} onChange={(e) => setDeadTarget(e.target.value)}>
                <option value="">选目标</option>
                {s.alive.map((x) => <option key={x} value={x}>{name(x)}（{cn(meta, s.roles[x])}）</option>)}
              </select>
            </div>
            <p className="muted small">{mode === 'moonchild' ? '若选到善良玩家，今晚将由月之子诅咒死亡。' : '若选到邪恶玩家，邪恶阵营立即获胜！'}</p>
            <div className="row">
              <button className="primary" disabled={busy || !deadBy || !deadTarget}
                onClick={() => send({ t: mode, by: +deadBy, target: +deadTarget })}>确认</button>
              <button className="ghost" onClick={() => setMode(null)}>取消</button>
            </div>
          </div>
        )}

        {mode === 'savant' && (
          <div className="card inner savant-box">
            <div className="row between wrap" style={{ marginTop: 0 }}>
              <h4 style={{ margin: 0 }}>博学者拜访 · 10 大类真假断言引擎</h4>
              <span className="tag">{s.vortox_active ? '涡流生效：双假句' : '引擎精准验证：一真一假'}</span>
            </div>
            <div className="row wrap">
              <select value={savantBy} onChange={(e) => setSavantBy(e.target.value)}>
                <option value="">选择博学者座位</option>
                {s.alive.map((x) => <option key={x} value={x}>{name(x)}（{cn(meta, s.roles[x])}）</option>)}
              </select>
              <select value={savantIntent} onChange={(e) => setSavantIntent(e.target.value)} aria-label="控场意图">
                <option value="balance">控场：平衡局势</option>
                <option value="protect">控场：掩护邪恶</option>
                <option value="help">控场：辅助善良</option>
              </select>
              <button type="button" className="btn-skip" disabled={savantBusy || !savantBy} onClick={() => genSavantAi(null)}>
                {savantBusy ? '引擎筛选中…' : savantAi ? '重新生成' : '生成双声明 + 题库'}
              </button>
              {savantAi && (
                <button type="button" className="ghost small" disabled={savantBusy} onClick={() => genSavantAi(savantHistory)}>换一组</button>
              )}
            </div>
            {savantAi && (
              <div className="hint small">
                <b>{savantAi.model}</b>：{savantAi.reason}
                {savantAi.all_false
                  ? <><br />假句①：{savantAi.truth}<br />假句②：{savantAi.lie}</>
                  : <><br />真句：{savantAi.truth}<br />假句：{savantAi.lie}</>}
              </div>
            )}
            {savantErr && <p className="warn small">{savantErr}</p>}

            {/* 点菜自选区：引擎算好的 100% 精准真话/假话池，2 秒自搭神级双声明 */}
            {savantAi?.pool && (
              <details className="savant-pool">
                <summary>展开本局精准真假备选池（点 1 句真 + 1 句假，2 秒自选搭配）</summary>
                <div className="savant-pool-grid">
                  {!savantAi.all_false && (
                    <div>
                      <div className="pool-head good">引擎验证 · 真话备选</div>
                      <div className="pool-list">
                        {savantAi.pool.truths.map((it, idx) => (
                          <button key={idx} type="button" className={'pool-chip' + (savantPickA === it.text ? ' on' : '')}
                            onClick={() => pickFromPool('A', it.text)}>
                            <span className="pcat">{it.cat}</span>{it.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="pool-head demon">引擎验证 · 假话备选{savantAi.all_false ? '（涡流/醉毒：可点选两条）' : ''}</div>
                    <div className="pool-list">
                      {savantAi.pool.lies.map((it, idx) => (
                        <button key={idx} type="button" className={'pool-chip' + (savantPickB === it.text || (savantAi.all_false && savantPickA === it.text) ? ' on' : '')}
                          onClick={() => pickFromPool(savantAi.all_false && !savantPickA ? 'A' : 'B', it.text)}>
                          <span className="pcat">{it.cat}</span>{it.text}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </details>
            )}

            <textarea rows={3} placeholder="1. 第一条声明&#10;2. 第二条声明" value={savantText} onChange={(e) => setSavantText(e.target.value)} />
            <div className="row wrap">
              <button type="button" className="btn-skip" disabled={!savantText.trim()}
                onClick={() => onShow?.({ type: 'info', seat: +savantBy || null, role: 'savant', info: { text: savantText.trim() } })}>
                <Icon name="eye" size={16} />亮屏给博学者看
              </button>
              <button className="primary" disabled={busy || !savantBy || savantText.trim().length < 2}
                onClick={async () => { if (await send({ t: 'savant', by: +savantBy, text: savantText.trim() })) { setSavantText(''); setSavantAi(null) } }}>确认记录</button>
              <button className="ghost" onClick={() => setMode(null)}>取消</button>
            </div>
          </div>
        )}

        {mode === 'artist' && (
          <div className="card inner">
            <h4>艺术家一次性提问</h4>
            <label className="field"><span>提问玩家</span>
              <select value={artistBy} onChange={(e) => setArtistBy(e.target.value)}>
                <option value="">选择艺术家座位</option>
                {s.alive.map((x) => <option key={x} value={x}>{name(x)}（{cn(meta, s.roles[x])}）</option>)}
              </select>
            </label>
            <label className="field"><span>是非题内容</span>
              <input maxLength={160} placeholder="例如：1号到4号之中有恶魔吗？" value={artistQ} onChange={(e) => setArtistQ(e.target.value)} />
            </label>
            <div className="row wrap">
              <span>说书人回答：</span>
              {['是', '否', '未知'].map((ans) => (
                <button key={ans} type="button" className={'num-btn' + (artistAns === ans ? ' on' : '')} onClick={() => setArtistAns(ans)}>{ans}</button>
              ))}
            </div>
            <div className="row wrap">
              <button type="button" className="btn-skip" disabled={!artistQ.trim()}
                onClick={() => onShow?.({ type: 'info', seat: +artistBy || null, role: 'artist', info: { text: `问：${artistQ.trim()}\n答：${artistAns}` } })}>
                <Icon name="eye" size={16} />亮屏展示答案
              </button>
              <button className="primary" disabled={busy || !artistBy || !artistQ.trim()}
                onClick={async () => { if (await send({ t: 'artist', by: +artistBy, question: artistQ.trim(), answer: artistAns })) setArtistQ('') }}>确认记录</button>
              <button className="ghost" onClick={() => setMode(null)}>取消</button>
            </div>
          </div>
        )}

        {mode === 'juggler' && (
          <div className="card inner">
            <h4>第一天公开杂耍猜测（1–5 组）</h4>
            <label className="field"><span>杂耍艺人座位</span>
              <select value={jugBy} onChange={(e) => setJugBy(e.target.value)}>
                <option value="">选择存活玩家</option>
                {s.alive.map((x) => <option key={x} value={x}>{name(x)}（{cn(meta, s.roles[x])}）</option>)}
              </select>
            </label>
            {jugList.map((g, idx) => (
              <div key={idx} className="row wrap">
                <select value={g.seat} onChange={(e) => { const v = [...jugList]; v[idx] = { ...g, seat: e.target.value }; setJugList(v) }}>
                  <option value="">座位</option>
                  {seats.map((x) => <option key={x} value={x}>{name(x)}</option>)}
                </select>
                <span>是</span>
                <select value={g.role} onChange={(e) => { const v = [...jugList]; v[idx] = { ...g, role: e.target.value }; setJugList(v) }}>
                  <option value="">猜角色</option>
                  {Object.entries(edTeams).map(([t, rs]) => (
                    <optgroup key={t} label={TEAM_CN[t]}>{rs.map((r) => <option key={r} value={r}>{cn(meta, r)}</option>)}</optgroup>
                  ))}
                </select>
                {jugList.length > 1 && <button type="button" className="ghost small" onClick={() => setJugList(jugList.filter((_, i) => i !== idx))}>删</button>}
              </div>
            ))}
            {jugList.length < 5 && (
              <button type="button" className="ghost small" onClick={() => setJugList([...jugList, { seat: '', role: '' }])}>+ 增加一条猜测</button>
            )}
            <div className="row">
              <button className="primary" disabled={busy || !jugBy || jugList.some((g) => !g.seat || !g.role)}
                onClick={() => send({ t: 'juggler', by: +jugBy, guesses: jugList.map((g) => ({ seat: +g.seat, role: g.role })) })}>确认记录</button>
              <button className="ghost" onClick={() => setMode(null)}>取消</button>
            </div>
          </div>
        )}

        <hr />
        <p>{s.day_closed ? '准备入夜。' : willExecute ? `结束白天将处决 ${name(willExecute)}（${cn(meta, s.roles[willExecute])}）` : '目前没有人达到处决条件，结束白天将无人处决。'}</p>
        {hasAlivePacifist && willExecGood && (
          <label className="chk">
            <input type="checkbox" checked={pacifistSave} onChange={(e) => setPacifistSave(e.target.checked)} />
            和平主义者生效：保下 {name(willExecute)} 免于处决死亡
          </label>
        )}
        <button className="primary" disabled={busy} onClick={() => send({ t: 'end_day', ...(pacifistSave ? { pacifist_save: true } : {}) })}>
          <Icon name="moon" />结束白天，入夜
        </button>
      </div>
    </div>
  )
}

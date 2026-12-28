import { useCallback, useEffect, useState } from 'react'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import Icon, { Logo } from './Icon.jsx'
import { EDITION_CN } from './util.js'

const TOKEN_KEY = 'botc_admin_session_token'

const CAT_META = {
  bug: { label: '规则/计算 Bug', cls: 'demon' },
  suggestion: { label: '功能建议/催剧本', cls: 'good' },
  ai: { label: 'AI 推荐反馈', cls: 'minion' },
  ui: { label: '界面/手机体验', cls: 'outsider' },
}

const INTENT_CN = {
  balance: '平衡局势',
  frame: '诬陷目标',
  protect: '保护恶魔',
  help: '给好人甜头',
}

function shortDevice(ua = '') {
  if (!ua) return '未知设备'
  const tags = []
  if (/MicroMessenger/i.test(ua)) tags.push('微信')
  if (/iPhone|iPad/i.test(ua)) tags.push('iOS')
  else if (/Android/i.test(ua)) tags.push('Android')
  else if (/Windows/i.test(ua)) tags.push('Windows')
  else if (/Macintosh|Mac OS/i.test(ua)) tags.push('Mac')
  if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) tags.push('Safari')
  else if (/Chrome|CriOS/i.test(ua)) tags.push('Chrome')
  return tags.join(' · ') || ua.slice(0, 28)
}

async function fetchOverview(token) {
  const r = await fetch('/api/admin/overview', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    const e = new Error(typeof data.detail === 'string' ? data.detail : `请求失败（${r.status}）`)
    e.status = r.status
    throw e
  }
  return data
}

export default function Admin() {
  const [token, setToken] = useState(() => {
    try { return sessionStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
  })
  const [inputToken, setInputToken] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState('feedback')
  const [gameFilter, setGameFilter] = useState('all') // all | active | completed | dropped | reset
  const [chartMode, setChartMode] = useState('traffic') // traffic | ai
  const [copiedKey, setCopiedKey] = useState(null)

  useEffect(() => {
    document.documentElement.dataset.theme = 'night'
    document.title = '司书密室 · 钟楼魔典运营统计'
  }, [])

  const load = useCallback(async (tk) => {
    if (!tk) return
    setLoading(true)
    setErr('')
    try {
      const res = await fetchOverview(tk)
      setData(res)
      setToken(tk)
      try { sessionStorage.setItem(TOKEN_KEY, tk) } catch { /* 忽略 */ }
    } catch (e) {
      setErr(e.message)
      if (e.status === 401 || e.status === 404) {
        setData(null)
        setToken('')
        try { sessionStorage.removeItem(TOKEN_KEY) } catch { /* 忽略 */ }
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (token && !data) load(token)
  }, [token, data, load])

  // 停留在密室页面时每 30 秒静默刷新一次实时在线人数（切后台自动暂停）
  useEffect(() => {
    if (!token || !data) return
    const id = setInterval(() => {
      if (!document.hidden) load(token)
    }, 30000)
    return () => clearInterval(id)
  }, [token, data, load])

  function onLogin(e) {
    e.preventDefault()
    const tk = inputToken.trim()
    if (!tk) return setErr('请输入管理员密钥')
    load(tk)
  }

  function logout() {
    setData(null)
    setToken('')
    setInputToken('')
    setErr('')
    try { sessionStorage.removeItem(TOKEN_KEY) } catch { /* 忽略 */ }
  }

  function copyJson(key, obj) {
    try {
      navigator.clipboard?.writeText(typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2))
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 2000)
    } catch { /* 忽略 */ }
  }

  async function downloadLake() {
    if (!token || exporting) return
    setExporting(true)
    setErr('')
    try {
      const r = await fetch('/api/admin/lake/export', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(typeof d.detail === 'string' ? d.detail : `导出失败（${r.status}）`)
      }
      const disp = r.headers.get('content-disposition') || ''
      const m = disp.match(/filename="([^"]+)"/)
      const filename = m ? m[1] : 'botc-lake.tar.gz'
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      setErr(e.message)
    } finally {
      setExporting(false)
    }
  }

  // ---------------- 门禁登录界面 ----------------
  if (!data) {
    return (
      <div className="admin-gate-wrap">
        <div className="card ornate-box admin-gate">
          <CornerFiligree />
          <div className="admin-gate-head">
            <Logo size={48} />
            <div className="eyebrow home-eyebrow" style={{ marginTop: 12, marginBottom: 4 }}>STORYTELLER ARCHIVE</div>
            <h1>司书密室</h1>
            <p className="muted small">请输入管理员密钥以查阅运营统计、对局沉淀与用户反馈</p>
            <OrnamentDivider />
          </div>

          <form onSubmit={onLogin} className="admin-login-form">
            <label className="field">
              <span>管理员密钥</span>
              <div className="row" style={{ margin: 0 }}>
                <input
                  className="grow"
                  type={showPwd ? 'text' : 'password'}
                  autoFocus
                  autoComplete="current-password"
                  placeholder="输入服务器配置的 ADMIN_TOKEN"
                  value={inputToken}
                  onChange={(e) => setInputToken(e.target.value)}
                />
                <button type="button" className="ghost icon-btn" onClick={() => setShowPwd((v) => !v)} title={showPwd ? '隐藏' : '显示'}>
                  <Icon name="eye" size={18} />
                </button>
              </div>
            </label>
            {err && <p className="warn small">{err}</p>}
            <button type="submit" className="primary big wide" disabled={loading} style={{ marginTop: 14 }}>
              <Icon name="shield" size={18} />{loading ? '正在验证密钥…' : '开启密室'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  const {
    server,
    live = { active_users: 0, active_games: 0, browsing_users: 0, window_play_min: 15, window_browse_min: 5, active_list: [] },
    summary,
    trend_14d: trend,
    lake_files: lakeFiles = [],
    recent_feedback: fbs = [],
    recent_recs: recs = [],
    recent_outcomes: outcomes = [],
    recent_games: games = [],
  } = data
  const llmPct = Math.min(100, Math.round((server.daily_llm_used / Math.max(1, server.daily_llm_limit)) * 100))
  const adoptPct = summary.total_outcomes ? Math.round((summary.adopted_outcomes / summary.total_outcomes) * 100) : 0
  const filteredGames = gameFilter === 'all' ? games : games.filter((g) => g.status === gameFilter)
  const fmtIdle = (sec) => (sec < 60 ? `${sec}秒前` : `${Math.floor(sec / 60)}分钟前`)

  return (
    <div className="admin-page">
      <header className="admin-top">
        <div className="admin-brand">
          <Logo size={30} />
          <div>
            <div className="admin-title">司书密室 · 运营与数据湖总览</div>
            <div className="admin-sub">
              更新于 {server.time} · 模型 <b>{server.model}</b>{server.thinking ? '（思考）' : ''} ·
              数据湖 {server.lake_kb} KB · 磁盘余量 {server.disk_free_gb ?? '-'} GB
            </div>
          </div>
        </div>
        <div className="row wrap" style={{ margin: 0 }}>
          <button className="primary small" onClick={downloadLake} disabled={exporting}>
            <Icon name="copy" size={15} />{exporting ? '打包中…' : '导出数据湖 (.tar.gz)'}
          </button>
          <button className="ghost small" onClick={() => load(token)} disabled={loading}>
            <Icon name="refresh" size={15} />{loading ? '刷新中…' : '刷新'}
          </button>
          <button className="ghost small" onClick={logout}>
            <Icon name="shield" size={15} />退出锁屏
          </button>
        </div>
      </header>

      {err && <div className="card warn">{err}</div>}

      {/* 此刻实时在线（严格区分「真正在带局」与「仅浏览首页」） */}
      <section className="card ornate-box admin-live-card">
        <CornerFiligree />
        <div className="admin-live-head">
          <div className="live-stat primary-live">
            <span className="live-dot" />
            <div>
              <div className="kpi-label">此刻正在带局（近 {live.window_play_min} 分钟真实对局操作）</div>
              <div className="live-num">
                {live.active_users} <span className="kpi-unit">人 · {live.active_games} 桌活跃</span>
              </div>
            </div>
          </div>
          <div className="live-stat secondary-live">
            <div>
              <div className="kpi-label">仅浏览首页 / 围观（近 {live.window_browse_min} 分钟未开局）</div>
              <div className="live-num muted-num">
                {live.browsing_users} <span className="kpi-unit">人</span>
              </div>
            </div>
          </div>
        </div>
        {live.active_list?.length > 0 ? (
          <div className="live-tables">
            {live.active_list.map((t, i) => (
              <span key={i} className="live-table-pill">
                <i className="live-dot small" />
                <b>{EDITION_CN[t.edition || 'tb'] || t.edition}</b>
                <span>{t.n}人 · 第{t.day}{t.phase === 'night' ? '夜' : t.phase === 'day' ? '天' : '（完）'} · {t.events_count}步</span>
                {t.room_id && <span className="muted">房间 {t.room_id}</span>}
                <span className="muted">{fmtIdle(t.idle_sec)}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="muted small" style={{ margin: '10px 0 0' }}>此刻暂无活跃对局（每 30 秒自动刷新）。</p>
        )}
      </section>

      {/* 4 宫格鎏金 KPI 卡 */}
      <section className="admin-kpis">
        <div className="card ornate-box kpi-card">
          <CornerFiligree />
          <div className="kpi-label">今日实时活跃（北京时间）</div>
          <div className="kpi-num">{summary.today_uv} <span className="kpi-unit">独立访客</span></div>
          <div className="kpi-meta">
            今日开局 <b>{summary.today_setups}</b> 场 · 推进 <b>{summary.today_applies}</b> 步 · 访问 {summary.today_visits} 次
          </div>
        </div>

        <div className="card ornate-box kpi-card">
          <CornerFiligree />
          <div className="kpi-label">今日 AI 额度与采纳</div>
          <div className="kpi-num">{server.daily_llm_used} <span className="kpi-unit">/ {server.daily_llm_limit}</span></div>
          <div className="kpi-bar"><i style={{ width: `${llmPct}%` }} /></div>
          <div className="kpi-meta">
            累计推荐 <b>{summary.total_recs}</b> 次（兜底 {summary.fallback_recs}） · 采纳率 <b>{adoptPct}%</b>
          </div>
        </div>

        <div className="card ornate-box kpi-card">
          <CornerFiligree />
          <div className="kpi-label">全量对局沉淀（含试用与中途）</div>
          <div className="kpi-num">{summary.total_games} <span className="kpi-unit">局</span></div>
          <div className="kpi-meta">
            打完 <b>{summary.completed_games}</b> · 进行中 <b>{summary.active_games || 0}</b> · 试用/中途 <b>{summary.dropped_games || 0}</b> · 均 {summary.avg_players || '-'} 人
          </div>
        </div>

        <div className="card ornate-box kpi-card">
          <CornerFiligree />
          <div className="kpi-label">用户反馈</div>
          <div className="kpi-num">{summary.total_feedback} <span className="kpi-unit">条</span></div>
          <div className="kpi-tags">
            <span className="tag demon">Bug {summary.feedback_by_cat.bug}</span>
            <span className="tag good">建议 {summary.feedback_by_cat.suggestion}</span>
            <span className="tag minion">AI {summary.feedback_by_cat.ai}</span>
            <span className="tag outsider">体验 {summary.feedback_by_cat.ui}</span>
          </div>
        </div>
      </section>

      {/* 近 14 天趋势 SVG 柱状图 */}
      <section className="card ornate-box admin-chart-card">
        <CornerFiligree />
        <div className="row between wrap" style={{ marginTop: 0 }}>
          <div>
            <h3 style={{ margin: 0 }}>近 14 天活跃趋势</h3>
            <span className="muted small">
              {chartMode === 'traffic' ? '鎏金柱 = 独立访客（UV） · 蓝柱 = 真实开局数' : '蓝柱 = AI 推荐次数 · 绯红柱 = 用户反馈数'}
            </span>
          </div>
          <div className="row" style={{ margin: 0 }}>
            <button className={'chip' + (chartMode === 'traffic' ? ' on' : '')} onClick={() => setChartMode('traffic')}>访客与开局</button>
            <button className={'chip' + (chartMode === 'ai' ? ' on' : '')} onClick={() => setChartMode('ai')}>AI 与反馈</button>
          </div>
        </div>
        <TrendChart rows={trend} mode={chartMode} />
      </section>

      {/* 明细 Tab 区域 */}
      <section className="card ornate-box admin-detail-card">
        <CornerFiligree />
        <nav className="tabs admin-tabs">
          <button className={tab === 'feedback' ? 'on' : ''} onClick={() => setTab('feedback')}>
            用户反馈（{fbs.length}）
          </button>
          <button className={tab === 'recs' ? 'on' : ''} onClick={() => setTab('recs')}>
            AI 推荐（{recs.length}）
          </button>
          <button className={tab === 'outcomes' ? 'on' : ''} onClick={() => setTab('outcomes')}>
            采纳偏好（{outcomes.length}）
          </button>
          <button className={tab === 'games' ? 'on' : ''} onClick={() => setTab('games')}>
            全部对局（{games.length}）
          </button>
          <button className={tab === 'files' ? 'on' : ''} onClick={() => setTab('files')}>
            数据湖文件（{lakeFiles.length}）
          </button>
        </nav>

        {tab === 'feedback' && (
          fbs.length === 0 ? (
            <p className="muted center-text" style={{ padding: '32px 0' }}>还没有收到用户反馈，可点击上方其他标签直接查看数据湖中的 AI 推荐、采纳偏好与归档对局。</p>
          ) : (
            <div className="admin-list">
              {fbs.map((f, idx) => {
                const cm = CAT_META[f.category] || CAT_META.suggestion
                const ck = `fb-${idx}`
                return (
                  <article key={idx} className="admin-item">
                    <div className="row between wrap" style={{ margin: 0 }}>
                      <div className="row wrap" style={{ margin: 0 }}>
                        <span className={'admin-pill ' + cm.cls}>{cm.label}</span>
                        <span className="muted small">{f.time}</span>
                        <span className="tag">{f.page === 'room' ? `魔典房间 ${f.room_id}` : '首页'}</span>
                        <span className="tag">{shortDevice(f.ua)}</span>
                      </div>
                      {f.contact && <span className="hint small">联系：{f.contact}</span>}
                    </div>
                    <p className="admin-item-body">{f.content}</p>
                    {f.game && (
                      <details className="admin-snap">
                        <summary>
                          附带脱敏对局快照：{f.game.n} 人局 · 第 {f.game.day} {f.game.phase === 'night' ? '夜' : f.game.phase === 'day' ? '天' : '（已结束）'} · 共 {f.game.events_count} 步
                        </summary>
                        <div className="row between" style={{ marginTop: 6 }}>
                          <span className="muted small">可直接复制用于本地 replay() 复现</span>
                          <button type="button" className="ghost small" onClick={() => copyJson(ck, f.game.events)}>
                            <Icon name="copy" size={14} />{copiedKey === ck ? '已复制' : '复制事件 JSON'}
                          </button>
                        </div>
                        <pre className="admin-pre">{JSON.stringify(f.game.events, null, 2)}</pre>
                      </details>
                    )}
                  </article>
                )
              })}
            </div>
          )
        )}

        {tab === 'recs' && (
          recs.length === 0 ? (
            <p className="muted center-text" style={{ padding: '32px 0' }}>暂无 AI 推荐记录。</p>
          ) : (
            <div className="admin-list">
              {recs.map((r, idx) => {
                const ck = `rec-${idx}`
                return (
                  <article key={idx} className="admin-item">
                    <div className="row between wrap" style={{ margin: 0 }}>
                      <div className="row wrap" style={{ margin: 0 }}>
                        <span className={'admin-pill ' + (r.source === 'model' ? 'good' : 'minion')}>
                          {r.model || r.source}
                        </span>
                        <span className="muted small">{r.time}</span>
                        <span className="tag">{EDITION_CN[r.edition || 'tb'] || r.edition}</span>
                        <span className="tag">{r.n}人 · 第{r.day}夜</span>
                        <span className="tag">{INTENT_CN[r.intent_kind] || r.intent_kind}</span>
                        {r.fixed?.length > 0 && <span className="tag fixed">规则修正 {r.fixed.join('、')} 号</span>}
                      </div>
                      <span className="muted small">{r.latency != null ? `${Number(r.latency).toFixed(1)}s` : '-'}</span>
                    </div>
                    {r.intent_text && <p className="small muted" style={{ margin: '6px 0 2px' }}>局势备注：{r.intent_text}</p>}
                    {r.reason && <p className="admin-item-body">{r.reason}</p>}
                    {r.error && <p className="warn small" style={{ margin: '4px 0 0' }}>{r.error}</p>}
                    <details className="admin-snap">
                      <summary>展开数据湖原始记录（含模型原始输出与推荐方案 JSON）</summary>
                      <div className="row between" style={{ marginTop: 6 }}>
                        <span className="muted small">rec_id: {r.rec_id || '-'}</span>
                        <button type="button" className="ghost small" onClick={() => copyJson(ck, r.raw_record)}>
                          <Icon name="copy" size={14} />{copiedKey === ck ? '已复制' : '复制原始 JSON'}
                        </button>
                      </div>
                      {r.raw_output && (
                        <>
                          <div className="muted small" style={{ marginTop: 8 }}>模型原始输出（raw）：</div>
                          <pre className="admin-pre">{r.raw_output}</pre>
                        </>
                      )}
                      <div className="muted small" style={{ marginTop: 8 }}>完整数据湖 JSONL 记录：</div>
                      <pre className="admin-pre">{JSON.stringify(r.raw_record, null, 2)}</pre>
                    </details>
                  </article>
                )
              })}
            </div>
          )
        )}

        {tab === 'outcomes' && (
          outcomes.length === 0 ? (
            <p className="muted center-text" style={{ padding: '32px 0' }}>暂无采纳/微调偏好样本。</p>
          ) : (
            <div className="admin-list">
              {outcomes.map((o, idx) => {
                const ck = `out-${idx}`
                return (
                  <article key={idx} className="admin-item">
                    <div className="row between wrap" style={{ margin: 0 }}>
                      <div className="row wrap" style={{ margin: 0 }}>
                        <span className={'admin-pill ' + (o.adopted ? (o.edited ? 'minion' : 'good') : 'outsider')}>
                          {o.adopted ? (o.edited ? '采纳并微调' : '直接采纳') : '手动填写'}
                        </span>
                        <span className="muted small">{o.time}</span>
                        <span className="tag">{EDITION_CN[o.edition || 'tb'] || o.edition}</span>
                        <span className="tag">{o.seat}号 · {o.role || '-'}</span>
                        <span className="tag">第 {o.day} 夜</span>
                      </div>
                      {o.rec_id && <span className="muted small">rec_id: {o.rec_id}</span>}
                    </div>
                    <p className="admin-item-body small">
                      最终给出信息：<code>{JSON.stringify(o.final_info)}</code>
                    </p>
                    <details className="admin-snap">
                      <summary>展开完整 JSONL 记录</summary>
                      <div className="row between" style={{ marginTop: 6 }}>
                        <span className="muted small">rec_outcome 原始信封</span>
                        <button type="button" className="ghost small" onClick={() => copyJson(ck, o.raw_record)}>
                          <Icon name="copy" size={14} />{copiedKey === ck ? '已复制' : '复制 JSON'}
                        </button>
                      </div>
                      <pre className="admin-pre">{JSON.stringify(o.raw_record, null, 2)}</pre>
                    </details>
                  </article>
                )
              })}
            </div>
          )
        )}

        {tab === 'games' && (
          <>
            <div className="row wrap" style={{ marginBottom: 12 }}>
              {[
                ['all', `全部 (${games.length})`],
                ['active', `进行中 (${games.filter((g) => g.status === 'active').length})`],
                ['completed', `已完成 (${games.filter((g) => g.status === 'completed').length})`],
                ['dropped', `试用 / 中途退出 (${games.filter((g) => g.status === 'dropped').length})`],
                ['reset', `手动重开 (${games.filter((g) => g.status === 'reset').length})`],
              ].map(([k, label]) => (
                <button key={k} type="button" className={'chip' + (gameFilter === k ? ' on' : '')} onClick={() => setGameFilter(k)}>{label}</button>
              ))}
            </div>
            {filteredGames.length === 0 ? (
              <p className="muted center-text" style={{ padding: '32px 0' }}>该分类下暂无对局记录。</p>
            ) : (
              <div className="admin-list">
                {filteredGames.map((g, idx) => {
                  const ck = `game-${idx}`
                  const stBadge = g.status === 'completed'
                    ? { cls: g.winner === 'good' ? 'good' : 'demon', text: `${g.winner === 'good' ? '已完成 · 好人胜' : '已完成 · 邪恶胜'}${g.win_reason ? ' · ' + g.win_reason : ''}` }
                    : g.status === 'active'
                      ? { cls: 'good', text: '进行中（实时）' }
                      : g.status === 'reset'
                        ? { cls: 'outsider', text: '手动重开' }
                        : { cls: 'minion', text: '试用 / 中途退出' }
                  return (
                    <article key={g.game_id || idx} className="admin-item">
                      <div className="row between wrap" style={{ margin: 0 }}>
                        <div className="row wrap" style={{ margin: 0 }}>
                          <span className={'admin-pill ' + stBadge.cls}>{stBadge.text}</span>
                          <span className="muted small">更新 {g.time}</span>
                          <span className="tag">{EDITION_CN[g.edition || 'tb'] || g.edition}</span>
                          <span className="tag">{g.n} 人局</span>
                          <span className="tag">第 {g.day} {g.phase === 'night' ? '夜' : g.phase === 'day' ? '天' : '轮'} · {g.events_count} 步</span>
                          {g.last_event && <span className="tag">末步：{g.last_event}</span>}
                          {g.room_id && <span className="tag">房间 {g.room_id}</span>}
                        </div>
                      </div>
                      <details className="admin-snap">
                        <summary>展开整局脱敏事件快照（{g.events_count} 步 · 开局于 {g.started_time || g.time}）</summary>
                        <div className="row between" style={{ marginTop: 6 }}>
                          <span className="muted small">game_id: {g.game_id || '-'} · 可直接复制用于复盘重放</span>
                          <button type="button" className="ghost small" onClick={() => copyJson(ck, g.raw_record)}>
                            <Icon name="copy" size={14} />{copiedKey === ck ? '已复制' : '复制整局 JSON'}
                          </button>
                        </div>
                        <pre className="admin-pre">{JSON.stringify(g.raw_record, null, 2)}</pre>
                      </details>
                    </article>
                  )
                })}
              </div>
            )}
          </>
        )}

        {tab === 'files' && (
          lakeFiles.length === 0 ? (
            <p className="muted center-text" style={{ padding: '32px 0' }}>数据湖暂无落盘文件。</p>
          ) : (
            <>
              <div className="row between wrap" style={{ marginBottom: 10 }}>
                <span className="muted small">共 {lakeFiles.length} 个按天分区 JSONL 文件，总计 {server.lake_kb} KB</span>
                <button className="primary small" onClick={downloadLake} disabled={exporting}>
                  {exporting ? '打包中…' : '一键打包下载全部数据湖 (.tar.gz)'}
                </button>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>分区类型</th>
                      <th>日期文件名</th>
                      <th>记录条数</th>
                      <th>体积</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lakeFiles.map((f, idx) => (
                      <tr key={idx}>
                        <td><span className="tag" style={{ marginLeft: 0 }}>{f.type}</span></td>
                        <td><code>{f.type}/{f.name}</code></td>
                        <td><b>{f.rows}</b> 条</td>
                        <td className="muted small">{f.kb} KB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </section>
    </div>
  )
}

function TrendChart({ rows, mode }) {
  const k1 = mode === 'traffic' ? 'uv' : 'recs'
  const k2 = mode === 'traffic' ? 'setups' : 'feedbacks'
  const c1 = mode === 'traffic' ? '#e3c178' : '#7aa9dc'
  const c2 = mode === 'traffic' ? '#5f94c9' : '#e8606f'
  const maxVal = Math.max(4, ...rows.flatMap((r) => [r[k1] || 0, r[k2] || 0]))
  const W = 840
  const H = 190
  const padB = 28
  const padT = 20
  const plotH = H - padB - padT
  const slotW = W / Math.max(1, rows.length)

  return (
    <div className="admin-chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="admin-chart-svg" role="img" aria-label="近 14 天趋势图">
        {[0, 0.5, 1].map((p) => {
          const y = padT + plotH * (1 - p)
          return (
            <line key={p} x1="0" y1={y} x2={W} y2={y} stroke="rgba(212,175,106,0.14)" strokeDasharray={p === 0 ? undefined : '4 4'} />
          )
        })}
        {rows.map((r, i) => {
          const x = i * slotW + slotW * 0.18
          const bw = Math.max(8, slotW * 0.28)
          const v1 = r[k1] || 0
          const v2 = r[k2] || 0
          const h1 = (v1 / maxVal) * plotH
          const h2 = (v2 / maxVal) * plotH
          return (
            <g key={r.day}>
              <rect x={x} y={padT + plotH - h1} width={bw} height={Math.max(2, h1)} rx="3" fill={c1} opacity={v1 ? 0.92 : 0.22} />
              {v1 > 0 && (
                <text x={x + bw / 2} y={padT + plotH - h1 - 5} textAnchor="middle" fontSize="11" fill={c1} fontWeight="700">{v1}</text>
              )}
              <rect x={x + bw + 4} y={padT + plotH - h2} width={bw} height={Math.max(2, h2)} rx="3" fill={c2} opacity={v2 ? 0.92 : 0.22} />
              {v2 > 0 && (
                <text x={x + bw + 4 + bw / 2} y={padT + plotH - h2 - 5} textAnchor="middle" fontSize="11" fill={c2} fontWeight="700">{v2}</text>
              )}
              <text x={x + bw + 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#a99bb8">{r.label}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

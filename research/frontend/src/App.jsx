import { useEffect, useMemo, useState } from 'react'
import { EVIL, GamesView, Grimoire, RolesView, RulesView } from './Base.jsx'

const ALL = ['ar', 'dllm', 'qwen7b', 'dream7b']
const kind = k => (k === 'dllm' || k === 'dream7b' ? 'dllm' : 'ar')
const BAND = [0.4, 0.6]

// ---------- 统计 ----------
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN)
const median = a => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
// best-of-N 的期望：从 m 个候选里无放回抽 N 个取最大值（第 i 小的值当最大值的概率 = C(i-1,N-1)/C(m,N)）
function bestOf(vals, N) {
  const v = [...vals].sort((x, y) => x - y), m = v.length
  if (m < N) return NaN
  let p = 1, e = 0
  for (let j = 0; j < N; j++) p *= (j + 1) / (m - j)  // p = 1/C(m,N)，之后按 C(i-1,N-1) 递推
  for (let i = N; i <= m; i++) { e += p * v[i - 1]; p *= i / (i - N + 1) }
  return e
}
const ci = (p, n) => (n ? 1.96 * Math.sqrt((p * (1 - p)) / n) : 0)
// 双比例 z 检验（双侧）：两个模型的合法率是否显著不同
function zTest(p1, n1, p2, n2) {
  if (!n1 || !n2) return NaN
  const p = (p1 * n1 + p2 * n2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
  if (!se) return p1 === p2 ? 1 : 0
  const z = Math.abs(p1 - p2) / se
  return 2 * (1 - normCdf(z))
}
function normCdf(z) {
  const t = 1 / (1 + 0.2316419 * z)
  const d = 0.3989423 * Math.exp((-z * z) / 2)
  return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
}

function agg(trials) {
  const ok = trials.filter(t => !t.error)
  const ev = ok.map(t => t.eval).filter(Boolean)
  const legal = ev.filter(e => e.legal)
  const bal = ok.map(t => t.eval?.balance ?? 0)
  const side = o => {
    const s = ok.filter(t => t.order === o)
    return { n: s.length, legal: mean(s.map(t => +!!t.eval?.legal)), bal: mean(s.map(t => t.eval?.balance ?? 0)) }
  }
  const f = side('forward'), r = side('reverse')
  return {
    n: ok.length, errors: trials.length - ok.length,
    parsed: mean(ok.map(t => +!!t.parsed)),
    legal: mean(ok.map(t => +!!t.eval?.legal)),
    slotOk: mean(ok.map(t => t.eval?.slot_ok ?? 0)),
    bal: mean(bal),
    inBand: mean(ok.map(t => +(!!t.eval?.legal && t.eval.win >= BAND[0] && t.eval.win <= BAND[1]))),
    win: mean(legal.map(e => e.win)),
    latency: median(ok.map(t => t.latency)), tps: median(ok.map(t => t.tps)),
    nfe: median(ok.map(t => t.nfe).filter(x => x != null)), gpu: median(ok.map(t => t.gpu_seconds).filter(x => x != null)),
    rawLegal: mean(ok.map(t => +!!(t.raw_legal ?? t.eval?.legal))),
    repaired: mean(ok.map(t => t.repaired?.length ?? 0)),
    fwd: f, rev: r, orderGap: Math.abs(f.legal - r.legal), balGap: Math.abs(f.bal - r.bal),
  }
}

const pct = x => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : '—')
const num = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—')
const pv = p => (!Number.isFinite(p) ? '—' : p < 0.001 ? 'p<0.001' : `p=${p.toFixed(3)}`)

// ---------- 组件 ----------
function Strip({ rows, onPick, picked, search }) {
  // rows: [{label, cls, items:[{win, legal, key, t}]}]
  return (
    <div className="strip">
      <div className="axis">
        <span style={{ left: `${BAND[0] * 100}%`, width: `${(BAND[1] - BAND[0]) * 100}%` }} className="band" />
        {[0, 25, 50, 75, 100].map(v => <span key={v} className="tick" style={{ left: `${v}%` }}>{v}%</span>)}
      </div>
      {rows.map(r => (
        <div className="strip-row" key={r.label}>
          <div className="strip-label">{r.label}</div>
          <div className="strip-track">
            <span style={{ left: `${BAND[0] * 100}%`, width: `${(BAND[1] - BAND[0]) * 100}%` }} className="band" />
            {search != null && <span className="search-mark" style={{ left: `${search * 100}%` }} title="搜索上界" />}
            {r.items.filter(it => it.win != null).map(it => (
              <button key={it.key} title={`胜率 ${pct(it.win)}${it.legal ? '' : '（违规）'}`}
                className={`dot ${r.cls} ${it.legal ? '' : 'illegal'} ${picked === it.key ? 'picked' : ''}`}
                style={{ left: `${it.win * 100}%`, top: `${8 + (hash(it.key) % 22)}px` }}
                onClick={() => onPick(it)} />
            ))}
          </div>
          <div className="strip-note">{r.note}</div>
        </div>
      ))}
    </div>
  )
}
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

function Bar({ v, cls }) {
  return <div className="bar"><span className={cls} style={{ width: `${Math.max(0, Math.min(1, v || 0)) * 100}%` }} /></div>
}

function Inspector({ item, sc, roles }) {
  if (!item) return <div className="inspector empty">点击上方任意一个点，查看这组信息、违规原因和求解器给出的证据。</div>
  const e = item.eval || {}
  const demon = sc.seats.find(p => p.role === 'imp').seat
  const fmt = v => {
    if (!v || typeof v !== 'object') return JSON.stringify(v)
    if (v.none) return '场上没有外来者'
    const parts = []
    if (v.players) parts.push(`${v.players.join('、')}号`)
    if (v.role) parts.push(roles[v.role] || v.role)
    if (v.number != null) parts.push(`数字 ${v.number}`)
    if (v.yes != null) parts.push(v.yes ? '是' : '否')
    return parts.join(' · ')
  }
  return (
    <div className="inspector">
      <div className="insp-head">
        <b>{item.source}</b>
        {item.order && <span className="chip">{item.order === 'forward' ? '正序' : '倒序'}</span>}
        {item.latency != null && <span className="chip">{num(item.latency, 2)}s · {Math.round(item.tps)} tok/s</span>}
        <span className={`chip ${e.legal ? 'ok' : 'bad'}`}>{e.legal ? '全部合法' : '有违规'}</span>
      </div>
      <div className="insp-grid">
        <div>
          <h4>生成的信息</h4>
          <table className="tbl">
            <tbody>
              {sc.slots.map(s => {
                const err = e.report?.[s.seat], fixed = item.repaired?.includes(s.seat)
                return (
                  <tr key={s.seat}>
                    <td>{s.seat}号 {s.role_cn}</td>
                    <td>{fmt(item.infos?.[s.seat])}</td>
                    <td className={err ? 'bad' : 'ok'}>{err || (fixed ? '✓ 规则层修正' : '✓')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div>
          <h4>好人视角求解结果</h4>
          {e.win == null ? <p className="muted">{e.worlds === 0 ? '信息互相矛盾，没有自洽世界。' : '格式不合法，未进入求解。'}</p> : <>
            <p className="kv">自洽世界 <b>{e.worlds}</b> · 好人胜率预估 <b>{pct(e.win)}</b> · 平衡分 <b>{num(e.balance)}</b></p>
            <div className="post">
              {sc.seats.map(p => (
                <div key={p.seat} className="post-row">
                  <span className={p.seat === demon ? 'hl-demon' : p.seat === sc.target ? 'hl-target' : ''}>{p.seat}号</span>
                  <Bar v={e.p_demon?.[p.seat]} cls={p.seat === demon ? 'fill-demon' : 'fill'} />
                  <span className="muted">{pct(e.p_demon?.[p.seat])}</span>
                </div>
              ))}
              <p className="muted small">条形为好人眼中“该座位是恶魔”的后验概率；红色是真恶魔，金色标签是误导目标。</p>
            </div>
          </>}
        </div>
      </div>
      {item.text && <details><summary>模型原始输出</summary><pre>{item.text}</pre></details>}
    </div>
  )
}

function ClaimCard({ title, sub, rows }) {
  return (
    <div className="claim-card">
      <h3>{title}</h3>
      <p className="muted small">{sub}</p>
      <table className="tbl compact">
        <thead><tr><th></th><th>AR</th><th>dLLM</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

function Experiment() {
  const [meta, setMeta] = useState(null)
  const [res, setRes] = useState({ trials: [], baselines: {} })
  const [sid, setSid] = useState('s1')
  const [pair, setPair] = useState('api')
  const [arch, setArch] = useState('pipeline')
  const [picked, setPicked] = useState(null)
  const [busy, setBusy] = useState({})
  const [err, setErr] = useState('')

  const load = () => fetch('/api/results').then(r => r.json()).then(setRes)
  useEffect(() => {
    fetch('/api/meta').then(r => r.json()).then(setMeta).catch(() => setErr('连接后端失败，请先启动 uvicorn。'))
    load()
  }, [])

  const trials = useMemo(() => res.trials.filter(t => (t.arch || 'raw') === arch), [res, arch])
  const by = useMemo(() => {
    const m = {}
    for (const t of trials) ((m[t.scenario] ??= {})[t.model] ??= []).push(t)
    return m
  }, [trials])
  const all = useMemo(() => Object.fromEntries(ALL.map(k => [k, agg(trials.filter(t => t.model === k))])), [trials])

  if (!meta) return <p className="muted">{err || '加载中…'}</p>
  const sc = meta.scenarios.find(s => s.id === sid)
  const roles = meta.roles_cn
  const P = meta.pairs[pair], MODELS = [P.ar, P.dllm]
  const overall = { ar: all[P.ar], dllm: all[P.dllm] }
  const cur = { ar: by[sid]?.[P.ar] || [], dllm: by[sid]?.[P.dllm] || [] }
  const A = agg(cur.ar), D = agg(cur.dllm)
  const base = res.baselines[sid]
  const label = k => meta.models[k].label

  const run = async (model) => {
    setBusy(b => ({ ...b, [model]: true })); setErr('')
    try {
      const r = await fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scenario: sid, model, n: 2, arch }) })
      if (!r.ok) throw new Error((await r.json()).detail)
      await load()
    } catch (e) { setErr(String(e.message || e)) }
    setBusy(b => ({ ...b, [model]: false }))
  }

  const item = (t, i, src) => ({ ...t, key: `${src}-${i}`, source: src, win: t.eval?.win ?? null, legal: !!t.eval?.legal })
  const rows = [
    { label: 'AR', cls: 'ar', items: cur.ar.map((t, i) => item(t, i, label(P.ar))), note: `${A.n} 次 · 违规 ${pct(1 - A.legal)}` },
    { label: 'dLLM', cls: 'dllm', items: cur.dllm.map((t, i) => item(t, i, label(P.dllm))), note: `${D.n} 次 · 违规 ${pct(1 - D.legal)}` },
    { label: '随机合法', cls: 'rand', items: (base?.random || []).map((t, i) => item(t, i, '随机合法基线')), note: '规则层枚举后随机挑' },
  ]
  // 各场景 best-of-N 期望平衡分，再对场景取平均
  const bon = (k, N) => mean(meta.scenarios.map(s => bestOf((by[s.id]?.[k] || []).filter(t => !t.error).map(t => t.eval?.balance ?? 0), N)).filter(Number.isFinite))
  const PIPE = arch === 'pipeline'
  const slotErr = (trials, seat) => mean(trials.filter(t => !t.error).map(t => +(t.eval?.report?.[seat] != null || !t.parsed)))

  return (
    <div>
      <header className="sub-head">
        <div>
          <p className="muted">实验对比使用早期的 10 个独立场景（s1–s10），尚未迁移到 10 局 × 4 夜的对局。</p>
        </div>
        <div className="models">
          {ALL.map(k => <span key={k} className={`chip ${kind(k)}`}>{label(k)} {meta.models[k].ready ? '●' : '○'}</span>)}
        </div>
      </header>

      {err && <div className="error">{err}</div>}

      <section>
        <h2>四个模型总表</h2>
        <table className="tbl matrix four">
          <thead><tr><th>模型</th><th>组</th><th>样本</th><th>全部合法率</th><th>信息位合规率</th><th>JSON 可解析</th><th>正/倒序合法率</th><th>平均平衡分</th><th>合法且平衡</th><th>延迟中位数</th><th>tok/s</th><th>NFE（前向次数）</th></tr></thead>
          <tbody>
            {Object.entries(meta.pairs).flatMap(([pk, pp]) => [pp.ar, pp.dllm].map(k => {
              const a = all[k]
              return (
                <tr key={k} className={pk === pair ? 'active' : ''} onClick={() => setPair(pk)}>
                  <td className={`left ${k === pp.dllm ? 'c-dllm' : 'c-ar'}`}>{label(k)}</td>
                  <td className="muted">{pk === 'api' ? 'API' : '7B 同底座'}</td>
                  <td>{a.n}{a.errors ? <span className="muted"> (+{a.errors} 错)</span> : ''}</td>
                  <td>{pct(a.legal)} <span className="muted small">±{pct(ci(a.legal, a.n))}</span></td>
                  <td>{pct(a.slotOk)}</td><td>{pct(a.parsed)}</td>
                  <td>{pct(a.fwd.legal)} / {pct(a.rev.legal)}</td>
                  <td>{num(a.bal)}</td><td>{pct(a.inBand)}</td>
                  <td>{num(a.latency)}s</td><td>{num(a.tps, 0)}</td><td>{num(a.nfe, 0)}</td>
                </tr>
              )
            }))}
          </tbody>
        </table>
        <p className="muted small">当前显示：{PIPE ? '合理架构' : '原始架构'}。API 组比的是“能买到的产品”，规模未公开；7B 组 Dream 由 Qwen2.5-7B 初始化，同底座同规模，差异主要来自解码范式。点击一行切换下方对比的组。</p>

        <div className="pair-switch">
          {[['pipeline', '合理架构：规则层菜单 → 模型选 → 规则层修正 → 求解器挑选'], ['raw', '原始架构：模型直接生成']].map(([k, v]) =>
            <button key={k} className={k === arch ? 'on' : ''} onClick={() => { setArch(k); setPicked(null) }}>{v}</button>)}
        </div>
        <div className="pair-switch">
          {Object.entries(meta.pairs).map(([k, v]) => <button key={k} className={k === pair ? 'on' : ''} onClick={() => { setPair(k); setPicked(null) }}>{v.title}</button>)}
        </div>
        <h2>总览：四项优势是否成立 <span className="muted small">（{P.title}）</span></h2>
        {!res.trials.length && <p className="muted">还没有实验数据。在 backend/.env 配置两个 key 后运行 <code>python experiment.py --n 10</code>，或在下方场景里点“采样”。</p>}
        <div className="claims">
          <ClaimCard title="有约束" sub={PIPE ? '合理架构下最终输出由规则层保证合法；这里看模型自己选对的比例和需要修正的位数。' : '清醒玩家必须得到真信息、格式合法、占卜对象不可改。'}
            rows={[...(PIPE ? [['模型原始全部合法', pct(overall.ar.rawLegal), pct(overall.dllm.rawLegal)],
              ['平均修正位数', num(overall.ar.repaired), num(overall.dllm.repaired)]] : []),['全部合法率', `${pct(overall.ar.legal)} ±${pct(ci(overall.ar.legal, overall.ar.n))}`, `${pct(overall.dllm.legal)} ±${pct(ci(overall.dllm.legal, overall.dllm.n))}`],
              ['单个信息位合规率', pct(overall.ar.slotOk), pct(overall.dllm.slotOk)],
              ['JSON 可解析率', pct(overall.ar.parsed), pct(overall.dllm.parsed)],
              ['显著性', pv(zTest(overall.ar.legal, overall.ar.n, overall.dllm.legal, overall.dllm.n)), '']]} />
          <ClaimCard title="双向" sub="同一场景把信息位倒序输出。从左到右逐个生成的模型应该更受顺序影响。"
            rows={[['正序合法率', pct(overall.ar.fwd.legal), pct(overall.dllm.fwd.legal)],
              ['倒序合法率', pct(overall.ar.rev.legal), pct(overall.dllm.rev.legal)],
              ['合法率顺序差', pct(overall.ar.orderGap), pct(overall.dllm.orderGap)],
              ['平衡分顺序差', num(overall.ar.balGap), num(overall.dllm.balGap)]]} />
          <ClaimCard title="速度" sub="墙钟延迟与吞吐取中位数。NFE = 模型前向次数（仅 7B 组可测），与实现无关的速度证据。"
            rows={[['延迟中位数', `${num(overall.ar.latency)}s`, `${num(overall.dllm.latency)}s`],
              ['输出 tok/s', num(overall.ar.tps, 0), num(overall.dllm.tps, 0)],
              ['NFE 中位数', num(overall.ar.nfe, 0), num(overall.dllm.nfe, 0)],
              ['纯 GPU 耗时', overall.ar.gpu ? `${num(overall.ar.gpu)}s` : '—', overall.dllm.gpu ? `${num(overall.dllm.gpu)}s` : '—'],
              ['错误/超时', overall.ar.errors, overall.dllm.errors]]} />
          <ClaimCard title="效果" sub={`平衡分 = 1 − |胜率 − 50%| / 50%，违规记 0。胜率落在 ${BAND[0] * 100}–${BAND[1] * 100}% 视为平衡。`}
            rows={[['平均平衡分', num(overall.ar.bal), num(overall.dllm.bal)],
              ['合法且平衡的比例', pct(overall.ar.inBand), pct(overall.dllm.inBand)],
              ['合法候选平均胜率', pct(overall.ar.win), pct(overall.dllm.win)],
              ['best-of-4 平衡分', num(bon(P.ar, 4)), num(bon(P.dllm, 4))],
              ['best-of-8 平衡分', num(bon(P.ar, 8)), num(bon(P.dllm, 8))]]} />
        </div>

        <table className="tbl matrix">
          <thead>
            <tr><th>场景</th><th>样本 AR/dLLM</th><th>合法率 AR</th><th>合法率 dLLM</th><th>显著性</th><th>平衡分 AR</th><th>平衡分 dLLM</th><th>搜索上界</th><th>顺序差 AR</th><th>顺序差 dLLM</th><th>延迟 AR</th><th>延迟 dLLM</th></tr>
          </thead>
          <tbody>
            {meta.scenarios.map(s => {
              const a = agg(by[s.id]?.[P.ar] || []), d = agg(by[s.id]?.[P.dllm] || [])
              const better = (x, y) => (x > y ? 'win' : '')
              return (
                <tr key={s.id} className={s.id === sid ? 'active' : ''} onClick={() => { setSid(s.id); setPicked(null) }}>
                  <td className="left">{s.title}</td>
                  <td>{a.n}/{d.n}</td>
                  <td className={better(a.legal, d.legal)}>{pct(a.legal)}</td>
                  <td className={better(d.legal, a.legal)}>{pct(d.legal)}</td>
                  <td className="muted">{pv(zTest(a.legal, a.n, d.legal, d.n))}</td>
                  <td className={better(a.bal, d.bal)}>{num(a.bal)}</td>
                  <td className={better(d.bal, a.bal)}>{num(d.bal)}</td>
                  <td className="muted">{num(res.baselines[s.id]?.search.eval.balance)}</td>
                  <td>{pct(a.orderGap)}</td><td>{pct(d.orderGap)}</td>
                  <td className={better(d.latency, a.latency)}>{num(a.latency, 1)}s</td>
                  <td className={better(a.latency, d.latency)}>{num(d.latency, 1)}s</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section>
        <div className="tabs">
          {meta.scenarios.map((s, i) => (
            <button key={s.id} className={s.id === sid ? 'on' : ''} onClick={() => { setSid(s.id); setPicked(null) }}>{i + 1}</button>
          ))}
        </div>
        <h2>{sc.title}</h2>
        <div className="scene">
          <Grimoire sc={sc} />
          <div className="scene-info">
            <p className="goal"><b>说书人目标</b>　{sc.goal}</p>
            <table className="tbl">
              <thead><tr><th>今晚信息位</th><th>约束</th><th>合法选项数</th><th>AR 违规率</th><th>dLLM 违规率</th></tr></thead>
              <tbody>
                {sc.slots.map(s => (
                  <tr key={s.seat}>
                    <td>{s.seat}号 {s.role_cn}</td>
                    <td className={s.must_true ? 'bad' : 'ok'}>{s.must_true ? '必须为真' : '可造假'}</td>
                    <td>{s.n_options}</td>
                    <td><Bar v={slotErr(cur.ar, s.seat)} cls="fill-ar" /> {pct(slotErr(cur.ar, s.seat))}</td>
                    <td><Bar v={slotErr(cur.dllm, s.seat)} cls="fill-dllm" /> {pct(slotErr(cur.dllm, s.seat))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sc.history.length > 0 && (
              <details><summary>已公开信息（{sc.history.length} 条，含邪恶假报）</summary>
                <ul className="hist">{sc.history.map((h, i) => <li key={i}>第{h.night}夜 {h.seat}号：<code>{JSON.stringify(h.info)}</code></li>)}</ul>
              </details>
            )}
            <details><summary>发给两个模型的同一份 prompt（{PIPE ? "合理架构，含规则层菜单" : "原始架构"}）</summary><pre>{sc.prompt[arch]}</pre></details>
            <div className="run">
              {MODELS.map(k => (
                <button key={k} disabled={busy[k] || !meta.models[k].ready} onClick={() => run(k)} className={kind(k)}>
                  {busy[k] ? '采样中…' : `${label(k)} 实时采样 ×2（正序+倒序）`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <h3>好人胜率预估分布 <span className="muted small">（每个点是一次生成；空心点 = 违反约束；竖线 = 搜索上界；阴影 = 平衡区间）</span></h3>
        <Strip rows={rows} picked={picked?.key} onPick={setPicked} search={base?.search.eval.win} />
        <div className="mini">
          <span>AR：合法 {pct(A.legal)} · 平衡分 {num(A.bal)} · 延迟 {num(A.latency)}s</span>
          <span>dLLM：合法 {pct(D.legal)} · 平衡分 {num(D.bal)} · 延迟 {num(D.latency)}s</span>
          <span>合法率差异 {pv(zTest(A.legal, A.n, D.legal, D.n))}</span>
          {base && <button className="link" onClick={() => setPicked({ ...base.search, key: 'search', source: '搜索上界（300 组随机合法候选中最平衡者）' })}>查看搜索上界</button>}
        </div>
        <Inspector item={picked} sc={sc} roles={roles} />
      </section>

      <footer className="muted small">
        胜率预估假设：此后白天好人按恶魔后验做概率匹配处决，每晚恶魔随机杀一名好人，且不再获得新信息。它是一个可解释的相对指标，不是真实对局胜率。
        两个模型的规模和训练数据不同，这里比较的是“两款可用的 API 产品”，不是严格控制变量的范式对照。
      </footer>
    </div>
  )
}

const TABS = [['rules', '规则'], ['roles', '角色'], ['games', '对局'], ['exp', '实验对比']]

export default function App() {
  const [tab, setTab] = useState(() => { try { return localStorage.getItem('tab') || 'games' } catch { return 'games' } })
  const [base, setBase] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { fetch('/api/base').then(r => r.json()).then(setBase).catch(() => setErr('连接后端失败，请先启动 uvicorn。')) }, [])
  const go = k => { setTab(k); try { localStorage.setItem('tab', k) } catch { /* 无痕模式等 */ } }
  const roles = base ? Object.fromEntries(base.roles.map(r => [r.id, r.cn])) : {}
  return (
    <div className="app">
      <header>
        <div>
          <h1>说书人信息台</h1>
          <p className="muted">血染钟楼 · 暗流涌动 · AR 与 dLLM 的说书人信息生成对比</p>
        </div>
        <nav className="nav">{TABS.map(([k, t]) => <button key={k} className={k === tab ? 'on' : ''} onClick={() => go(k)}>{t}</button>)}</nav>
      </header>
      {err && <div className="error">{err}</div>}
      {tab === 'exp' ? <Experiment /> : !base ? <p className="muted">加载中…</p> :
        tab === 'rules' ? <RulesView base={base} /> : tab === 'roles' ? <RolesView base={base} /> : <GamesView base={base} roles={roles} />}
    </div>
  )
}

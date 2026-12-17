import { useState } from 'react'
import { clientId, req } from './api.js'
import { CornerFiligree, OrnamentDivider } from './Filigree.jsx'
import Icon from './Icon.jsx'
import { CloseBtn, Modal } from './ui.jsx'

const CATEGORIES = [
  ['suggestion', '功能建议 / 催新剧本'],
  ['bug', '规则或计算 Bug'],
  ['ai', 'AI 推荐不合理'],
  ['ui', '界面 / 手机体验'],
]

export default function FeedbackModal({ close, page = 'home', roomId = '', gameId = '', events = null }) {
  const [category, setCategory] = useState('suggestion')
  const [content, setContent] = useState('')
  const [contact, setContact] = useState('')
  const [website, setWebsite] = useState('') // 隐形蜜罐防脚本刷垃圾
  const [withGame, setWithGame] = useState(Boolean(events?.length))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [done, setDone] = useState(false)

  const trimmed = content.trim()
  const canSend = !busy && trimmed.length >= 5 && trimmed.length <= 800

  async function submit(e) {
    e.preventDefault()
    if (!canSend) return
    setBusy(true)
    setErr(null)
    try {
      await req('/api/feedback', {
        category,
        content: trimmed,
        contact: contact.trim(),
        website,
        page,
        room_id: roomId || '',
        game_id: gameId || '',
        client_id: clientId(),
        events: withGame && events?.length ? events : undefined,
      })
      setDone(true)
    } catch (ex) {
      setErr(ex.message || '提交失败，请稍后再试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal close={close} label="意见反馈与 Bug 上报" center className="ornate-box fb-modal">
      <CornerFiligree />
      <div className="row between">
        <h2 style={{ margin: 0 }}>反馈与建议</h2>
        <CloseBtn close={close} />
      </div>
      <p className="muted small" style={{ marginTop: 4 }}>
        工具刚上线不久，肯定还有很多不完善的地方，非常欢迎你来挑刺、报 Bug 或许愿新剧本。
      </p>
      <OrnamentDivider />

      {done ? (
        <div className="fb-done">
          <div className="fb-done-icon"><Icon name="check" size={34} /></div>
          <h3>已收到，非常感谢！</h3>
          <p className="muted">每一条反馈我都会认真看并持续打磨。如果留了联系方式，修好后我会第一时间回复你。</p>
          <button className="primary wide" onClick={close}>返回魔典</button>
        </div>
      ) : (
        <form onSubmit={submit} className="fb-form">
          <div className="field" style={{ marginTop: 4 }}>
            <span>反馈类型</span>
            <div className="row wrap" style={{ marginTop: 6 }}>
              {CATEGORIES.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={'chip' + (category === k ? ' on' : '')}
                  onClick={() => setCategory(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span className="row between" style={{ margin: 0 }}>
              <span>具体描述（至少 5 个字）</span>
              <span className="muted small">{trimmed.length} / 800</span>
            </span>
            <textarea
              rows={4}
              maxLength={800}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="比如：哪一步结算怪怪的？手机上哪里不好点？或者最希望先加《黯月初升》还是《梦殒春宵》？"
            />
          </label>

          <label className="field">
            <span>联系方式（选填）</span>
            <input
              maxLength={64}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="小红书昵称 / 邮箱，方便修好后通知你"
            />
          </label>

          {/* 隐藏蜜罐字段 */}
          <div style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} aria-hidden="true">
            <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          {events?.length > 0 && (
            <label className="chk small muted">
              <input type="checkbox" checked={withGame} onChange={(e) => setWithGame(e.target.checked)} />
              <span>附带当前对局匿名快照（自动隐藏玩家姓名），帮我更快定位 Bug</span>
            </label>
          )}

          {err && <p className="warn small">{err}</p>}

          <div className="row" style={{ marginTop: 14 }}>
            <button type="submit" className="primary grow" disabled={!canSend}>
              {busy ? '正在提交…' : '提交反馈'}
            </button>
            <button type="button" className="ghost" onClick={close}>取消</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

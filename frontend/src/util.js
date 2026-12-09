// 角色与信息的显示工具
export const TEAM_CN = { townsfolk: '镇民', outsider: '外来者', minion: '爪牙', demon: '恶魔' }
export const STEP_CN = { minion_info: '爪牙互认', demon_info: '恶魔互认' }

export const cn = (meta, r) => (r && meta.roles[r] ? meta.roles[r].cn : STEP_CN[r] || r || '')
export const teamOf = (meta, r) => (meta.roles[r] ? meta.roles[r].team : '')
export const isEvil = (meta, r) => ['minion', 'demon'].includes(teamOf(meta, r))
export const pct = (x) => (x == null ? '' : `${Math.round(x * 100)}%`)

export function seatName(names, s) {
  const n = names?.[s - 1]
  return n && n !== `${s}号` ? `${s}号 ${n}` : `${s}号`
}

export function fmtInfo(meta, role, v, names) {
  if (!v) return ''
  const p = (s) => seatName(names, s)
  if (v.none) return '场上没有外来者'
  if (v.players && v.role) return `${p(v.players[0])}、${p(v.players[1])} 之中有一位是${cn(meta, v.role)}`
  if ('number' in v) return role === 'chef' ? `${v.number} 对相邻的邪恶玩家` : `${v.number} 名邪恶邻座`
  if ('yes' in v) return `${v.players ? `${p(v.players[0])}、${p(v.players[1])} 之中` : ''}${v.yes ? '有' : '没有'}恶魔`
  if ('player' in v) return `${p(v.player)} 是${cn(meta, v.role)}`
  if (v.role) return `${role === 'undertaker' ? '被处决的人是' : ''}${cn(meta, v.role)}`
  return JSON.stringify(v)
}

export const STEP_HINT = {
  minion_info: '唤醒所有爪牙，让他们互相认识并指出恶魔。',
  demon_info: '唤醒恶魔，指出爪牙，并展示三个不在场的好人角色（伪装）。',
  poisoner: '投毒者选择一名玩家下毒。',
  monk: '僧侣选择一名其他玩家保护。',
  imp: '小恶魔选择一名玩家杀死（可以选自己 → 传位）。',
  butler: '管家选择一名其他玩家作为主人。',
  fortune_teller: '占卜师选择两名玩家。',
  ravenkeeper: '守鸦人今晚死亡：唤醒他选择一名玩家。',
  spy: '间谍查看魔典。',
  scarlet_woman: '红唇女郎：告诉她她已成为小恶魔。',
}

// 随机发牌（按人数配置，男爵 +2 外来者）
export function randomDeal(meta, n) {
  const pick = (arr, k) => [...arr].sort(() => Math.random() - 0.5).slice(0, k)
  let [T, O, M] = meta.composition[n]
  const minions = pick(meta.teams.minion, M)
  if (minions.includes('baron')) { T -= 2; O += 2 }
  const roles = [...pick(meta.teams.townsfolk, T), ...pick(meta.teams.outsider, O), ...minions, 'imp']
  return roles.sort(() => Math.random() - 0.5)
}

export function eventText(meta, e, names) {
  const s = (x) => seatName(names, x)
  switch (e.t) {
    case 'setup': return `开局：${e.roles.length} 人`
    case 'step': {
      const who = e.role ? `${e.seat ? s(e.seat) + ' ' : ''}${cn(meta, e.role)}：` : ''
      if (e.targets) return `${who}选择 ${e.targets.map(s).join('、')}`
      if (e.info) return `${who}得到信息${e.role && meta.roles[e.role] ? '「' + fmtInfo(meta, e.role, e.info, names) + '」' : ''}`
      if (e.choice != null) return `${who}说书人选择 ${s(e.choice)}`
      return `${who}完成`
    }
    case 'nominate': return `${s(e.by)} 提名 ${s(e.target)}`
    case 'vote': {
      const vs = [...(e.voters || [])].sort((a, b) => a - b)
      const ghosts = new Set(e.ghost_voters || [])
      const who = vs.map((x) => (ghosts.has(x) ? `${s(x)}（死者票）` : s(x))).join('、')
      return `对 ${s(e.target)} 投票：${vs.length} 票${who ? `（${who}）` : ''}`
    }
    case 'slayer': return `${s(e.by)} 对 ${s(e.target)} 开枪`
    case 'end_day': return '结束白天'
    case 'batch': return `信息板批量录入（${e.events.length} 条）`
    case 'claim': return e.role ? `${s(e.seat)} 声称 ${cn(meta, e.role)}` : `${s(e.seat)} 撤回声称`
    case 'report': return e.info ? `${s(e.seat)} 报出第 ${e.night} 夜信息` : `${s(e.seat)} 删除第 ${e.night} 夜信息`
    default: return e.t
  }
}

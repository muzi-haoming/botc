// 角色、剧本与信息的显示工具（支持暗流涌动 / 黯月初升 / 梦殒春宵）
export const TEAM_CN = { townsfolk: '镇民', outsider: '外来者', minion: '爪牙', demon: '恶魔' }
export const EDITION_CN = { tb: '暗流涌动', bmr: '黯月初升', snv: '梦殒春宵' }

export const STEP_CN = {
  minion_info: '爪牙互认',
  demon_info: '恶魔互认',
  lunatic_info: '疯子首夜伪装',
  evil_twin_info: '镜像双子互认',
  sailor_drunk: '水手醉酒裁决',
  innkeeper_drunk: '旅店老板醉酒裁决',
  exorcist_hit: '驱魔人压制恶魔',
  shabaloth_revive: '沙巴洛斯吐出复活',
  gossip: '造谣者致死裁决',
  moonchild_kill: '月之子诅咒结算',
  moonchild_pick: '月之子死亡选人',
  klutz_pick: '呆瓜死亡选人',
  snake_swap: '舞蛇人交换身份',
  barber: '理发师角色交换',
  sweetheart: '心上人永久醉酒',
  vigor_poison: '亡骨魔邻座中毒',
  pit_hag_deaths: '麻脸巫婆造魔裁决',
}

export const getEd = (meta, ed = 'tb') =>
  meta?.editions?.[ed] || { id: 'tb', cn: '暗流涌动', en: 'Trouble Brewing', roles: meta?.roles || {}, teams: meta?.teams || {} }

export const roleObj = (meta, r) => (r ? (meta?.all_roles?.[r] || meta?.roles?.[r] || null) : null)
export const cn = (meta, r) => {
  const o = roleObj(meta, r)
  return o ? o.cn : STEP_CN[r] || r || ''
}
export const teamOf = (meta, r) => roleObj(meta, r)?.team || ''
export const isDemon = (meta, r) => teamOf(meta, r) === 'demon'
export const isEvil = (meta, r) => ['minion', 'demon'].includes(teamOf(meta, r))
export const pct = (x) => (x == null ? '' : `${Math.round(x * 100)}%`)

export function seatName(names, s) {
  const n = names?.[s - 1]
  return n && n !== `${s}号` ? `${s}号 ${n}` : `${s}号`
}

// 计算当前剧本与在场角色允许的 (镇民, 外来者, 爪牙, 恶魔) 配比集合（与后端 allowed_compositions 保持一致）
export function allowedComps(meta, n, roles, ed = 'tb') {
  const base = meta?.composition?.[n]
  if (!base) return []
  const [T, O, M, D] = base
  const rs = new Set((roles || []).filter(Boolean))
  let deltas = [0]
  const addDelta = (ds) => {
    const next = new Set()
    for (const a of deltas) for (const b of ds) next.add(a + b)
    deltas = [...next]
  }
  if (ed === 'tb' && rs.has('baron')) addDelta([2])
  if (ed === 'bmr' && rs.has('godfather')) addDelta([-1, 1])
  if (ed === 'snv') {
    if (rs.has('fang_gu')) addDelta([1])
    if (rs.has('vigormortis')) addDelta([-1])
  }
  const edTeams = getEd(meta, ed).teams
  const maxT = (edTeams.townsfolk || []).length
  const maxO = (edTeams.outsider || []).length
  const out = []
  for (const d of deltas) {
    const nt = T - d
    const no = O + d
    if (nt >= 0 && no >= 0 && nt <= maxT && no <= maxO) {
      out.push([nt, no, M, D])
    }
  }
  return out.length ? out : [[T, O, M, D]]
}

export function fmtInfo(meta, role, v, names) {
  if (!v) return ''
  const p = (s) => seatName(names, s)
  if (v.none) return '场上没有外来者'
  if (typeof v.text === 'string') return v.text
  if (Array.isArray(v.roles)) {
    if ('player' in v) {
      return `${p(v.player)} 是 ${cn(meta, v.roles[0])} 或 ${cn(meta, v.roles[1])}`
    }
    return v.roles.length ? `在场外来者：${v.roles.map((r) => cn(meta, r)).join('、')}` : '场上没有外来者'
  }
  if (v.players && v.role) return `${p(v.players[0])}、${p(v.players[1])} 之中有一位是${cn(meta, v.role)}`
  if (v.players && 'yes' in v) {
    if (role === 'seamstress') return `${p(v.players[0])} 与 ${p(v.players[1])} ${v.yes ? '同一阵营' : '不同阵营'}`
    return `${p(v.players[0])}、${p(v.players[1])} 之中${v.yes ? '有' : '没有'}恶魔`
  }
  if (v.players && role === 'sage') return `${p(v.players[0])}、${p(v.players[1])} 之中有一位是恶魔`
  if ('yes' in v) {
    if (role === 'flowergirl') return v.yes ? '恶魔今天投了票' : '恶魔今天没有投票'
    if (role === 'town_crier') return v.yes ? '爪牙今天发起了提名' : '爪牙今天没有提名'
    return v.yes ? '是' : '否'
  }
  if ('number' in v) {
    if (role === 'chef') return `${v.number} 对相邻的邪恶玩家`
    if (role === 'empath') return `${v.number} 名邪恶邻座`
    if (role === 'chambermaid') return `所选两人中有 ${v.number} 人今晚醒来`
    if (role === 'clockmaker') return `恶魔与最近爪牙相距 ${v.number} 步`
    if (role === 'oracle') return `已死亡玩家中有 ${v.number} 名邪恶`
    if (role === 'juggler') return `昨天公开猜测命中了 ${v.number} 个`
    if (role === 'mathematician') return `今天有 ${v.number} 人的能力出现异常`
    return String(v.number)
  }
  if ('player' in v && v.role) {
    return role === 'grandmother'
      ? `孙子是 ${p(v.player)}（${cn(meta, v.role)}）`
      : `${p(v.player)} 是${cn(meta, v.role)}`
  }
  if (v.role) return `${role === 'undertaker' ? '被处决的人是' : ''}${cn(meta, v.role)}`
  return JSON.stringify(v)
}

export const STEP_HINT = {
  minion_info: '唤醒所有爪牙，让他们互相认识并指出恶魔。',
  demon_info: '唤醒恶魔，指出爪牙，并展示三个不在场的好人角色（伪装）。',
  lunatic_info: '按恶魔流程唤醒疯子，给出假爪牙与假伪装（绝不要暴露他是疯子）。',
  evil_twin_info: '同时唤醒镜像双子与善良双子，互相确认身份与角色。',
  // TB
  poisoner: '投毒者选择一名玩家下毒。',
  monk: '僧侣选择一名其他玩家保护。',
  imp: '小恶魔选择一名玩家杀死（可以选自己 → 传位）。',
  butler: '管家选择一名其他玩家作为主人。',
  fortune_teller: '占卜师选择两名玩家。',
  ravenkeeper: '守鸦人今晚死亡：唤醒他选择一名玩家。',
  spy: '间谍查看魔典。',
  scarlet_woman: '红唇女郎：告诉她她已成为小恶魔。',
  // BMR
  sailor: '水手选择一名存活玩家一起喝酒，随后由说书人决定其中一人醉酒。',
  chambermaid: '侍女选择两名其他存活玩家，随后告知其中有几人今晚因能力醒来。',
  exorcist: '驱魔人选择一名与昨晚不同的玩家；若选到恶魔，恶魔今晚不会醒来。',
  innkeeper: '旅店老板选择两名玩家今晚免死，随后由说书人指定其中一人醉酒。',
  gambler: '赌徒选择一名玩家并猜测其角色；若猜错，赌徒今晚死亡。',
  courtier: '侍臣（每局一次）：可选择一个角色令其醉酒三天三夜，也可跳过保留能力。',
  klutz_pick: '呆瓜已死亡：请选择他公开指定的存活玩家，若选中邪恶玩家则邪恶阵营立即获胜。',
  moonchild_pick: '月之子已死亡：请选择他公开指定的存活玩家，若选中善良玩家则今晚死亡。',
  professor: '教授（每局一次）：可选择一名已死亡玩家，若为镇民则复活；也可跳过。',
  lunatic: '唤醒疯子按他以为的恶魔选目标（无真实伤害，稍后可告知真恶魔）。',
  godfather: '教父：首夜得知在场外来者；白天若有外来者死亡，今晚可杀一名玩家。',
  devils_advocate: '魔鬼代言人选择一名与昨晚不同的存活玩家，明天他被处决不会死亡。',
  assassin: '刺客（每局一次）：可选择一名玩家无视保护直接死亡，也可跳过保留能力。',
  zombuul: '僵怖（仅白天无人死亡时醒来）：选择一名玩家死亡。',
  pukka: '普卡选择一名玩家下毒；上次被普卡中毒的玩家立即死亡并恢复健康。',
  shabaloth: '沙巴洛斯选择两名玩家死亡。',
  po: '珀可选择一名玩家死亡，或直接跳过蓄力（明晚将连杀三名玩家）。',
  // S&V
  philosopher: '哲学家（每局一次）：可选择一个善良角色获得其能力，也可跳过保留。',
  snake_charmer: '舞蛇人选择一名存活玩家；若选中恶魔，两人交换角色与阵营且原恶魔中毒。',
  dreamer: '筑梦师选择一名其他玩家，随后给出 1 个善良角色和 1 个邪恶角色（含其真实角色）。',
  seamstress: '女裁缝（每局一次）：可选择两名其他玩家查询是否同阵营，也可跳过保留。',
  witch: '女巫选择一名玩家下咒：明天若他发起提名将立即死亡（存活≤3时失效）。',
  cerenovus: '洗脑师选择一名玩家与一个善良角色，明天他须“疯狂”证明自己是该角色。',
  pit_hag: '麻脸巫婆选择一名玩家与一个不在场角色，将其变更为该角色。',
  barber: '理发师已死：恶魔可选择两名非恶魔玩家交换角色，也可跳过。',
  fang_gu: '方古选择一名玩家死亡；首次选中外来者时该外来者变为邪恶方古且原方古死亡。',
  vigormortis: '亡骨魔选择一名玩家死亡；杀死爪牙时爪牙保留能力且一名相邻镇民中毒。',
  no_dashii: '诺-达鲺选择一名玩家死亡（左右最近两名镇民已自动永久中毒）。',
  vortox: '涡流选择一名玩家死亡（在场时清醒镇民信息必须全假，白天无人处决则邪恶胜）。',
}

// 随机发牌（支持 TB / BMR / S&V 全部官方改配比角色）
export function randomDeal(meta, n, ed = 'tb') {
  const pick = (arr, k) => [...arr].sort(() => Math.random() - 0.5).slice(0, k)
  const edTeams = getEd(meta, ed).teams
  let [T, O, M, D] = meta.composition[n]
  const demons = pick(edTeams.demon, D)
  const minions = pick(edTeams.minion, M)
  if (ed === 'tb' && minions.includes('baron')) { T -= 2; O += 2 }
  if (ed === 'bmr' && minions.includes('godfather')) {
    const canMinus = O >= 1
    const canPlus = O + 1 <= edTeams.outsider.length && T >= 1
    const delta = canMinus && canPlus ? (Math.random() < 0.5 ? -1 : 1) : canPlus ? 1 : -1
    T -= delta; O += delta
  }
  if (ed === 'snv') {
    if (demons.includes('fang_gu') && O + 1 <= edTeams.outsider.length && T >= 1) { T -= 1; O += 1 }
    if (demons.includes('vigormortis') && O >= 1) { T += 1; O -= 1 }
  }
  const roles = [...pick(edTeams.townsfolk, T), ...pick(edTeams.outsider, O), ...minions, ...demons]
  return roles.sort(() => Math.random() - 0.5)
}

const ADJ_CN = {
  kill: '裁决死亡',
  execute: '强制处决',
  revive: '裁决复活',
  drunk: '切换醉酒',
  poison: '切换中毒',
  align: '转换阵营',
  role: '变更角色',
  mad: '设置疯狂',
}

export function eventText(meta, e, names) {
  const s = (x) => seatName(names, x)
  switch (e.t) {
    case 'setup': return `开局：${EDITION_CN[e.edition || 'tb'] || '暗流涌动'} · ${e.roles.length} 人`
    case 'step': {
      const who = e.role ? `${e.seat ? s(e.seat) + ' ' : ''}${cn(meta, e.role)}：` : ''
      if (e.skip) return `${who}跳过 / 蓄力`
      if (e.targets && e.targets.length > 0) {
        const extra = e.role_pick ? ` → ${cn(meta, e.role_pick)}` : ''
        return `${who}选择 ${e.targets.map(s).join('、')}${extra}`
      }
      if (e.role_pick) return `${who}选择角色 ${cn(meta, e.role_pick)}`
      if (e.info) return `${who}得到信息${e.role && roleObj(meta, e.role) ? '「' + fmtInfo(meta, e.role, e.info, names) + '」' : ''}`
      if (e.choice != null) return `${who}说书人选择 ${e.choice === 0 ? '无人 / 跳过' : s(e.choice)}`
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
    case 'gossip': return `${s(e.by)} 公开造谣「${e.statement}」（${e.is_true ? '为真' : '为假'}）`
    case 'moonchild': return `${s(e.by)}（月之子）死亡指定 ${s(e.target)}`
    case 'juggler': return `${s(e.by)} 公开杂耍猜测 ${(e.guesses || []).map((g) => `${s(g.seat)}=${cn(meta, g.role)}`).join('，')}`
    case 'klutz': return `${s(e.by)}（呆瓜）死亡指定 ${s(e.target)}`
    case 'savant': return `${s(e.by)}（博学者）拜访说书人获得双声明`
    case 'artist': return `${s(e.by)}（艺术家）提问「${e.question}」→ ${e.answer}`
    case 'st_adjust': {
      const extra = e.action === 'role' ? ` → ${cn(meta, e.value)}`
        : e.action === 'align' ? ` → ${e.value === 'evil' ? '邪恶' : '善良'}`
        : e.action === 'mad' ? (e.value ? `（${cn(meta, e.value)}）` : '（清除）')
        : ''
      return `说书人裁决：${s(e.seat)} ${ADJ_CN[e.action] || e.action}${extra}`
    }
    case 'end_day': return e.pacifist_save ? '结束白天（和平主义者保人）' : '结束白天'
    case 'batch': return `信息板批量录入（${e.events.length} 条）`
    case 'claim': return e.role ? `${s(e.seat)} 声称 ${cn(meta, e.role)}` : `${s(e.seat)} 撤回声称`
    case 'report': return e.info ? `${s(e.seat)} 报出第 ${e.night} 夜信息` : `${s(e.seat)} 删除第 ${e.night} 夜信息`
    default: return e.t
  }
}

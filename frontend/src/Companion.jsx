// 风格 A：维多利亚哥特鎏金线描角色纹章（22 暗流涌动角色 + 说书人钟楼纹章）
// 统一 48x48 视口、1.8px 蚀刻金线风格，无卡通元素。

export const ST_LINES = []

const SIGILS = {
  // 洗衣妇：洗衣木盆与泡沫
  washerwoman: (
    <>
      <path d="M10 22h28l-3 14a3 3 0 0 1-3 2H16a3 3 0 0 1-3-2l-3-14Z" />
      <path d="M8 22h32M13 28h22" />
      <circle cx="18" cy="16" r="2.5" />
      <circle cx="25" cy="13" r="3.5" />
      <circle cx="32" cy="16.5" r="2" />
    </>
  ),
  // 图书管理员：翻开的古籍
  librarian: (
    <>
      <path d="M24 15c-4-3-10-3-14-1v20c4-2 10-2 14 1 4-3 10-3 14-1V14c-4-2-10-2-14 1Z" />
      <path d="M24 15v20M14 20h6M14 25h6M28 20h6M28 25h6" />
    </>
  ),
  // 调查员：放大镜
  investigator: (
    <>
      <circle cx="21" cy="21" r="10" />
      <circle cx="21" cy="21" r="6" strokeOpacity="0.45" />
      <path d="M28.5 28.5 38 38" strokeWidth="2.6" />
      <path d="M18 17a5 5 0 0 1 5-1" />
    </>
  ),
  // 厨师：厨师帽
  chef: (
    <>
      <path d="M15 26c-4 0-6-3-6-6.5S11.5 13 15.5 13c1.2-3 4.5-5 8.5-5s7.3 2 8.5 5c4 0 6.5 3 6.5 6.5S37 26 33 26" />
      <path d="M15 26v10h18V26M15 32h18" />
    </>
  ),
  // 共情者：全视之眼与光芒
  empath: (
    <>
      <path d="M7 24c4.5-7 10.5-10.5 17-10.5S36.5 17 41 24c-4.5 7-10.5 10.5-17 10.5S11.5 31 7 24Z" />
      <circle cx="24" cy="24" r="5.5" />
      <circle cx="24" cy="24" r="2" fill="currentColor" stroke="none" />
      <path d="M24 8v3M14 10l1.5 2.5M34 10l-1.5 2.5" strokeOpacity="0.6" />
    </>
  ),
  // 占卜师：水晶球与底座
  fortune_teller: (
    <>
      <circle cx="24" cy="21" r="11" />
      <path d="M19 16a6 6 0 0 1 7-1" strokeOpacity="0.7" />
      <path d="M16 32h16l3 6H13l3-6Z" />
      <path d="M24 18v5M21.5 20.5h5" strokeOpacity="0.75" />
    </>
  ),
  // 送葬者：铁锹与墓碑
  undertaker: (
    <>
      <path d="M24 9v18" />
      <path d="M20 9h8" strokeWidth="2.2" />
      <path d="M18 27h12l-2 10a4 4 0 0 1-8 0l-2-10Z" />
      <path d="M12 39h24" strokeOpacity="0.55" />
    </>
  ),
  // 僧侣：圣盾十字
  monk: (
    <>
      <path d="M24 9 36 14v10c0 8-5 13-12 16-7-3-12-8-12-16V14l12-5Z" />
      <path d="M24 16v14M18 22h12" />
    </>
  ),
  // 守鸦人：展翅渡鸦
  ravenkeeper: (
    <>
      <path d="M8 21c5-5 11-5 16 0 5-5 11-5 16 0-5 1-9 4-12 9l-4 7-4-7c-3-5-7-8-12-9Z" />
      <circle cx="24" cy="18" r="2.2" />
      <path d="M24 15.5V12" />
    </>
  ),
  // 贞洁者：圣光百合
  virgin: (
    <>
      <path d="M24 38V14" />
      <path d="M24 22c-6-1-10-5-10-10 5 0 9 3 10 10Z" />
      <path d="M24 22c6-1 10-5 10-10-5 0-9 3-10 10Z" />
      <path d="M24 32c-5-1-8-4-9-8 4 0 7 2 9 8Z" />
      <path d="M24 32c5-1 8-4 9-8-4 0-7 2-9 8Z" />
    </>
  ),
  // 猎手：长弓与利箭
  slayer: (
    <>
      <path d="M15 11c9 4 9 22 0 26" />
      <path d="M15 11v26" strokeOpacity="0.5" />
      <path d="M12 24h24M31 19l5 5-5 5" />
      <path d="M12 21l3 3-3 3" />
    </>
  ),
  // 士兵：骑士盾牌与斜纹
  soldier: (
    <>
      <path d="M13 12h22v12c0 8-4.5 13-11 16-6.5-3-11-8-11-16V12Z" />
      <path d="M13 20l22-5M15 29l19-5" strokeOpacity="0.65" />
    </>
  ),
  // 镇长：维多利亚高礼帽
  mayor: (
    <>
      <path d="M15 31 17 13h14l2 18" />
      <path d="M10 31h28" strokeWidth="2.2" />
      <path d="M15.8 25h16.4" />
      <circle cx="24" cy="25" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  // 管家：手摇银铃
  butler: (
    <>
      <path d="M24 12a9 9 0 0 0-9 9v7l-3 4h24l-3-4v-7a9 9 0 0 0-9-9Z" />
      <path d="M21 32a3 3 0 0 0 6 0M24 9v3" />
    </>
  ),
  // 酒鬼：微斜的高脚酒杯
  drunk: (
    <>
      <path d="M16 11h16l-1.5 10a6.5 6.5 0 0 1-13 0L16 11Z" />
      <path d="M24 27v10M18 37h12" />
      <path d="M16.5 17c3 2 12-2 15 0" strokeOpacity="0.7" />
    </>
  ),
  // 隐士：古旧提灯
  recluse: (
    <>
      <path d="M19 13h10l2 5v14l-2 4H19l-2-4V18l2-5Z" />
      <path d="M21 13a3 3 0 0 1 6 0M17 18h14M17 32h14" />
      <path d="M24 22c2 2.5 2 5 0 6.5-2-1.5-2-4 0-6.5Z" />
    </>
  ),
  // 圣徒：光环与圣杯
  saint: (
    <>
      <ellipse cx="24" cy="12" rx="9" ry="2.5" />
      <path d="M17 19h14l-2 9a5 5 0 0 1-10 0l-2-9Z" />
      <path d="M24 33v6M19 39h10" />
    </>
  ),
  // 投毒者：倾斜的毒药瓶
  poisoner: (
    <>
      <path d="M29 10 38 19l-3 3-9-9 3-3Z" />
      <path d="M27 14 14 27a6.5 6.5 0 0 0 9.2 9.2L36 23" />
      <path d="M16 30h11" strokeOpacity="0.7" />
      <circle cx="20" cy="33" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  // 间谍：假面眼罩
  spy: (
    <>
      <path d="M9 22c2-5 7-7 15-4 8-3 13-1 15 4-1 6-6 9-12 7-2-1-4-1-6 0-6 2-11-1-12-7Z" />
      <ellipse cx="17.5" cy="23.5" rx="3.2" ry="2" />
      <ellipse cx="30.5" cy="23.5" rx="3.2" ry="2" />
    </>
  ),
  // 红唇女郎：红唇与玫瑰轮廓
  scarlet_woman: (
    <>
      <path d="M10 24c4-5 9-6 14-2 5-4 10-3 14 2-4 6-9 8-14 8s-10-2-14-8Z" />
      <path d="M12 24c4 2 8 2 12 1 4 1 8 1 12-1" strokeOpacity="0.65" />
    </>
  ),
  // 男爵：王冠与钱币
  baron: (
    <>
      <path d="M10 31 13 15l7 7 4-9 4 9 7-7 3 16H10Z" />
      <path d="M11 36h26" />
      <circle cx="24" cy="26" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  // 小恶魔：三叉戟
  imp: (
    <>
      <path d="M24 10v29" />
      <path d="M14 15v6a10 10 0 0 0 20 0v-6" />
      <path d="M21 13l3-4 3 4M11 18l3-4 3 4M31 18l3-4 3 4" />
    </>
  ),
  // 说书人：钟楼新月与指针
  storyteller: (
    <>
      <path d="M29 12a12 12 0 1 0 7 21 9.5 9.5 0 1 1-7-21Z" />
      <circle cx="28" cy="24" r="5" strokeOpacity="0.65" />
      <path d="M28 24v-3.5M28 24l2.5 1.8" />
    </>
  ),
  // 未知/未选角色：钥匙孔徽章
  veiled: (
    <>
      <circle cx="24" cy="20" r="5" />
      <path d="M21.5 24.5 19.5 35h9l-2-10.5" />
      <circle cx="24" cy="24" r="15" strokeDasharray="3 4" strokeOpacity="0.45" />
    </>
  ),
}

export default function Companion({ role, veiled, size = 48, className = '' }) {
  const key = veiled || !role || !SIGILS[role] ? 'veiled' : role
  return (
    <span className={`sigil ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none" stroke="currentColor"
        strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
        {SIGILS[key]}
      </svg>
    </span>
  )
}

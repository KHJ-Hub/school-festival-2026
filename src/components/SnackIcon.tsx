/**
 * 교사 관리 파일: 진열대·교환권에 쓰는 옛날 인쇄물 느낌의 간식 그림.
 * 축제 메뉴(팝콘 컵, 팝콘 봉투, 음료병, 세트)는 직접 그린 SVG로 보여 주고,
 * 표에 없는 메뉴는 예전처럼 이모지를 바랜 색으로 보여 줍니다.
 * 그림은 모두 이 파일에서 직접 그린 도형이라 저작권 걱정이 없습니다.
 */
type Kind = 'cup' | 'bag' | 'bottle' | 'set'

/** 메뉴 이름 → 그림 종류. 위에서부터 먼저 맞는 줄을 씁니다. */
const SNACK_ART: Array<[RegExp, Kind]> = [
  [/세트|꾸러미|선물|시크릿/, 'set'],
  [/음료|주스|에이드|콜라|사이다|탄산|우유|물$/, 'bottle'],
  [/작은|소형|맛보기|컵/, 'cup'],
  [/큰|대형|봉지|봉투|팝콘/, 'bag'],
]

const INK = '#1d3b2a'
const RED = '#c8322b'
const CREAM = '#fff4d6'
const CORN = '#f6d77a'
const KRAFT = '#d9a85b'

function Puffs({ y = 0 }: { y?: number }) {
  // 팝콘 알갱이: 크림색 동그라미를 겹쳐서 그립니다.
  const dots: Array<[number, number, number]> = [[22, 20, 7], [32, 15, 8], [42, 20, 7], [27, 24, 6], [37, 24, 6], [17, 26, 5], [47, 26, 5]]
  return (
    <g transform={`translate(0 ${y})`} stroke={INK} strokeWidth="1.6">
      {dots.map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} fill={i % 3 === 0 ? CORN : CREAM} />)}
    </g>
  )
}

function Cup() {
  return (
    <>
      <Puffs y={2} />
      <path d="M14 28 H50 L45 58 H19 Z" fill={CREAM} stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M20 28 L23 58 M28 28 L29 58 M36 28 L35 58 M44 28 L41 58" stroke={RED} strokeWidth="3.4" />
      <path d="M14 28 H50 L45 58 H19 Z" fill="none" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
    </>
  )
}

function Bag() {
  return (
    <>
      <Puffs y={-2} />
      <path d="M12 22 H52 L49 60 H15 Z" fill={KRAFT} stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M12 22 L16 27 L20 22 L24 27 L28 22 L32 27 L36 22 L40 27 L44 22 L48 27 L52 22" fill="none" stroke={INK} strokeWidth="1.6" />
      <circle cx="32" cy="42" r="10" fill={CREAM} stroke={RED} strokeWidth="2.4" />
      <text x="32" y="46.5" textAnchor="middle" fontSize="11" fontWeight="900" fill={RED} fontFamily="'Black Han Sans', sans-serif">팝콘</text>
    </>
  )
}

function Bottle() {
  // 투명한 옛날 사이다 병: 흰 라벨에 "사이다" 글씨, 기포 몇 개.
  return (
    <g>
      <rect x="26" y="4" width="12" height="5" rx="1.5" fill={RED} stroke={INK} strokeWidth="1.8" />
      <path d="M28 9 H36 V17 C36 22 43 23 43 30 V56 C43 59 41 60 39 60 H25 C23 60 21 59 21 56 V30 C21 23 28 22 28 17 Z" fill="#dff1ee" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <rect x="21" y="33" width="22" height="15" fill={CREAM} stroke={INK} strokeWidth="1.6" />
      <text x="32" y="43.5" textAnchor="middle" fontSize="6.6" fill={RED} fontFamily="'Black Han Sans', sans-serif">사이다</text>
      <g fill="#ffffff" stroke="#8cc7bd" strokeWidth="1">
        <circle cx="27" cy="53" r="1.8" /><circle cx="35" cy="55" r="1.4" /><circle cx="31" cy="27" r="1.3" /><circle cx="37" cy="29" r="1.6" />
      </g>
      <path d="M24.5 50 V56 M24.5 27 V31" stroke="#ffffffcc" strokeWidth="2" strokeLinecap="round" />
    </g>
  )
}

function SetArt() {
  return (
    <>
      <g transform="translate(-9 4) scale(.85)"><Bag /></g>
      <g transform="translate(22 10) scale(.8)"><Bottle /></g>
    </>
  )
}

export function snackArtKind(menuName: string): Kind | null {
  return SNACK_ART.find(([pattern]) => pattern.test(menuName))?.[1] ?? null
}

/** fallback: 그림이 없는 메뉴에 보여 줄 이모지 (VoucherArt의 snackEmoji 결과) */
export function SnackIcon({ menuName, fallback }: { menuName: string; fallback: string }) {
  const kind = snackArtKind(menuName)
  if (!kind) return <span className="snack-emoji-faded">{fallback}</span>
  return (
    <svg className="snack-art" viewBox="0 0 64 64" width="1em" height="1em" aria-hidden="true" focusable="false">
      {kind === 'cup' && <Cup />}
      {kind === 'bag' && <Bag />}
      {kind === 'bottle' && <Bottle />}
      {kind === 'set' && <SetArt />}
    </svg>
  )
}

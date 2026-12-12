/**
 * 교사 관리 파일: 진열대·교환권에 쓰는 옛날 인쇄물 느낌의 간식 그림.
 * 축제 메뉴(팝콘 컵, 팝콘 봉투, 음료병, 세트)는 직접 그린 SVG로 보여 주고,
 * 표에 없는 메뉴는 예전처럼 이모지를 바랜 색으로 보여 줍니다.
 * 그림은 모두 이 파일에서 직접 그린 도형이라 저작권 걱정이 없습니다.
 */
type Kind = 'taste' | 'cup' | 'bag' | 'bottle' | 'smallset' | 'bigset' | 'fullset' | 'set'

/** 메뉴 이름 → 그림 종류. 위에서부터 먼저 맞는 줄을 씁니다. */
const SNACK_ART: Array<[RegExp, Kind]> = [
  [/풀\s*세트/, 'fullset'],
  [/큰\s*세트/, 'bigset'],
  [/작은\s*세트/, 'smallset'],
  [/세트|꾸러미|선물|시크릿/, 'set'],
  [/맛보기/, 'taste'],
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
  // 투명한 옛날 음료수 병: 흰 라벨에 "음료수" 글씨, 기포 몇 개.
  return (
    <g>
      <rect x="26" y="4" width="12" height="5" rx="1.5" fill={RED} stroke={INK} strokeWidth="1.8" />
      <path d="M28 9 H36 V17 C36 22 43 23 43 30 V56 C43 59 41 60 39 60 H25 C23 60 21 59 21 56 V30 C21 23 28 22 28 17 Z" fill="#dff1ee" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <rect x="21" y="33" width="22" height="15" fill={CREAM} stroke={INK} strokeWidth="1.6" />
      <text x="32" y="43.5" textAnchor="middle" fontSize="6.6" fill={RED} fontFamily="'Black Han Sans', sans-serif">음료수</text>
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

function Eraser() {
  // 독도 지우개: 왼쪽은 하얀 지우개, 오른쪽은 파란 띠지에 "독도"
  return (
    <g>
      <rect x="6" y="26" width="52" height="24" rx="3" fill={CREAM} stroke={INK} strokeWidth="2.2" />
      <rect x="26" y="26" width="32" height="24" rx="3" fill="#4a7fb5" stroke={INK} strokeWidth="2.2" />
      <text x="42" y="42.5" textAnchor="middle" fontSize="11" fill={CREAM} fontFamily="'Black Han Sans', sans-serif">독도</text>
    </g>
  )
}

function Memo() {
  // 독도 메모지: 노란 메모장, 위쪽에 빨간 제본 띠
  return (
    <g>
      <rect x="12" y="10" width="40" height="46" rx="2" fill="#f6e27a" stroke={INK} strokeWidth="2.2" />
      <rect x="12" y="10" width="40" height="8" fill={RED} stroke={INK} strokeWidth="2.2" />
      <path d="M19 28 H45 M19 35 H45 M19 42 H38" stroke={INK} strokeWidth="1.6" />
      <text x="40" y="52" textAnchor="middle" fontSize="7" fill={RED} fontFamily="'Black Han Sans', sans-serif">독도</text>
    </g>
  )
}

function Taste() {
  // 맛보기: 작은 컵에 "맛보기" 빨간 띠
  return (
    <>
      <g transform="translate(9 18) scale(.72)"><Cup /></g>
      <g transform="rotate(-10 32 12)">
        <rect x="10" y="5" width="44" height="14" fill={RED} stroke={INK} strokeWidth="1.8" />
        <text x="32" y="15.5" textAnchor="middle" fontSize="9" fill={CREAM} fontFamily="'Black Han Sans', sans-serif">맛보기</text>
      </g>
    </>
  )
}

function SmallSet() {
  return (
    <>
      <g transform="translate(-5 6) scale(.82)"><Cup /></g>
      <g transform="translate(22 10) scale(.8)"><Bottle /></g>
    </>
  )
}

/** 세트 그림 사이의 "+" 표시 (x 위치만 받고 세로는 가운데). */
function Plus({ x }: { x: number }) {
  return <path d={`M${x - 4.5} 33 H${x + 4.5} M${x} 28.5 V37.5`} stroke={RED} strokeWidth="3.4" strokeLinecap="round" />
}

/** 큰 세트 = 팝콘 + 음료(기본) + 독도 지우개. 가로로 긴 그림(폭 120). */
function BigSet() {
  return (
    <>
      <SetArt />
      <Plus x={67} />
      <g transform="translate(70.5 6) rotate(-6 24 17) scale(.76)"><Eraser /></g>
    </>
  )
}

/** 풀세트 = 팝콘 + 음료(기본) + 독도 지우개 + 독도 메모지. 가로로 긴 그림(폭 166). */
function FullSet() {
  return (
    <>
      <SetArt />
      <Plus x={67} />
      <g transform="translate(70.5 6) rotate(-6 24 17) scale(.76)"><Eraser /></g>
      <Plus x={124} />
      <g transform="translate(124.5 8) scale(.72)"><Memo /></g>
    </>
  )
}

/** 가로로 긴 그림의 폭(세로는 항상 64). 나머지는 정사각형(64). */
const ART_WIDTH: Partial<Record<Kind, number>> = { bigset: 120, fullset: 166 }

export function snackArtKind(menuName: string): Kind | null {
  return SNACK_ART.find(([pattern]) => pattern.test(menuName))?.[1] ?? null
}

/** fallback: 그림이 없는 메뉴에 보여 줄 이모지 (VoucherArt의 snackEmoji 결과) */
export function SnackIcon({ menuName, fallback }: { menuName: string; fallback: string }) {
  const kind = snackArtKind(menuName)
  if (!kind) return <span className="snack-emoji-faded">{fallback}</span>
  const w = ART_WIDTH[kind] ?? 64
  return (
    <svg className={w > 64 ? 'snack-art snack-wide' : 'snack-art'} viewBox={`0 0 ${w} 64`} width={`${w / 64}em`} height="1em" aria-hidden="true" focusable="false">
      {kind === 'taste' && <Taste />}
      {kind === 'cup' && <Cup />}
      {kind === 'smallset' && <SmallSet />}
      {kind === 'bigset' && <BigSet />}
      {kind === 'fullset' && <FullSet />}
      {kind === 'bag' && <Bag />}
      {kind === 'bottle' && <Bottle />}
      {kind === 'set' && <SetArt />}
    </svg>
  )
}

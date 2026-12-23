/**
 * 교사 관리 파일: 재고 품목과 메뉴 구성품 계산(화면·저장 공통).
 * - 재고 수량은 품목(작은 팝콘, 음료 등)에만 있고, 메뉴는 가격과 구성품(품목 id → 개수)만 가집니다.
 * - 구성품 중 하나라도 필요한 개수보다 적게 남으면 그 메뉴는 품절입니다.
 * - 구성품은 최대 4종류(보안 규칙이 한 번에 확인할 수 있는 문서 수 때문에).
 */
export const MAX_COMPONENTS = 4

export type Components = Record<string, number>
export type StockItem = { id: string; name: string; qty: number; order: number }
export type MenuLike = { id: string; name: string; cost: number; enabled: boolean; components: Components }

export type Availability = { ok: true } | { ok: false; reason: string }

/** 메뉴를 지금 교환할 수 있는지(재고 기준). 판매 중지(enabled:false)는 따로 봅니다. */
export function menuAvailability(menu: MenuLike, items: StockItem[]): Availability {
  const parts = Object.entries(menu.components ?? {})
  if (parts.length === 0) return { ok: false, reason: '구성품을 정해 주세요' }
  for (const [itemId, count] of parts) {
    const item = items.find((entry) => entry.id === itemId)
    if (!item) return { ok: false, reason: '없는 품목이 들어 있어요' }
    if (item.qty < count) return { ok: false, reason: `${item.name} ${item.qty === 0 ? '0개' : '부족'}` }
  }
  return { ok: true }
}

/** 학생 함수(findEnabledMenu)에 넘길 메뉴: 재고가 모자라면 enabled를 false로 바꿔 "품절"이 되게 합니다. */
export function withStock<T extends MenuLike>(menus: T[], items: StockItem[]): T[] {
  return menus.map((menu) => (menu.enabled && !menuAvailability(menu, items).ok ? { ...menu, enabled: false } : menu))
}

/** "큰 팝콘 1 + 음료 1"처럼 사람이 읽는 구성. */
export function componentsText(components: Components, items: StockItem[]): string {
  const parts = Object.entries(components ?? {})
  if (parts.length === 0) return '구성품 없음'
  return parts.map(([itemId, count]) => `${items.find((item) => item.id === itemId)?.name ?? '지워진 품목'} ${count}`).join(' + ')
}

/** 개수가 0인 품목을 빼고 정리합니다. */
export function cleanComponents(components: Components): Components {
  return Object.fromEntries(Object.entries(components).filter(([, count]) => count > 0))
}

/** 구성품 검사: 1~4종류, 각 1~9개 정수. 문제가 있으면 안내 문구. */
export function checkComponents(components: Components): string | null {
  const parts = Object.entries(cleanComponents(components))
  if (parts.length === 0) return '구성품을 하나 이상 골라 주세요.'
  if (parts.length > MAX_COMPONENTS) return `구성품은 ${MAX_COMPONENTS}종류까지 넣을 수 있어요.`
  if (parts.some(([, count]) => !Number.isInteger(count) || count < 1 || count > 9)) return '구성품 개수는 1~9 사이 정수로 써 주세요.'
  return null
}

/** 축제 기본 구성(운영진 화면의 [축제 기본 구성 넣기]). 수량은 0으로 만들고 운영진이 실제 수량을 넣습니다. */
export const FESTIVAL_ITEMS: StockItem[] = [
  // 봉투가 한 종류(작은 봉투)라서 작은 팝콘은 1봉, 큰 팝콘은 2봉입니다.
  { id: 'small-popcorn', name: '팝콘 봉투', qty: 0, order: 0 },
  { id: 'taste-popcorn', name: '맛보기 팝콘', qty: 0, order: 1 },
  { id: 'drink', name: '음료', qty: 0, order: 2 },
  { id: 'dokdo-memo', name: '독도 메모지', qty: 0, order: 3 },
  { id: 'dokdo-eraser', name: '독도 지우개', qty: 0, order: 4 },
]

/** 예전 기본 구성에만 있던 품목. [축제 기본 구성]을 누르면 함께 지웁니다. */
export const OLD_FESTIVAL_ITEM_IDS = ['big-popcorn']

export const FESTIVAL_MENUS: MenuLike[] = [
  { id: 'taste', name: '맛보기', cost: 1, enabled: true, components: { 'taste-popcorn': 1 } },
  { id: 'small', name: '작은 팝콘', cost: 2, enabled: true, components: { 'small-popcorn': 1 } },
  { id: 'big', name: '큰 팝콘', cost: 3, enabled: true, components: { 'small-popcorn': 2 } },
  { id: 'small-set', name: '작은 세트', cost: 4, enabled: true, components: { 'small-popcorn': 1, drink: 1 } },
  { id: 'big-set', name: '큰 세트', cost: 5, enabled: true, components: { 'small-popcorn': 2, drink: 1, 'dokdo-eraser': 1 } },
  { id: 'full-set', name: '풀세트', cost: 6, enabled: true, components: { 'small-popcorn': 2, drink: 1, 'dokdo-eraser': 1, 'dokdo-memo': 1 } },
]

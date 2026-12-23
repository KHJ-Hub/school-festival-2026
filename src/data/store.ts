import { useEffect, useState } from 'react'
import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type QuerySnapshot,
  type Timestamp,
} from 'firebase/firestore'
import { auth, db } from '../firebase'
import { normalizeForCheck, type Account, type RosterEntry } from '../components/nicknameRules'
import { isJobGrant, JOB_GRANT_ID, type GrantKind } from '../components/jobGrant'
import { FESTIVAL_ITEMS, FESTIVAL_MENUS, OLD_FESTIVAL_ITEM_IDS, type Components, type StockItem } from '../components/stockRules'
import { DEMO_MENUS } from '../tasks/fixtures'
import type { CoinGrant, CoinRequest, SnackMenu, TaskVoucher } from '../tasks/taskTypes'

/**
 * 교사 관리 파일: Firestore에 읽고 쓰는 함수 모음. 화면(App, FestivalLive)은 여기만 부릅니다.
 *
 * 저장 구조 (보안 규칙은 firestore.rules)
 *   roster/{학번}                     { name }                         운영진만
 *   accounts/{학번}                   { uid, name, nickname, nicknameKey } 본인·운영진
 *   nicknames/{닉네임키}              { studentId, uid }               중복 확인용
 *   students/{학번}/requests/{id}     코인 신청                         본인·운영진
 *   students/{학번}/grants/{id}       지급 내역                         본인 읽기·운영진
 *                                     (알바 직접 지급은 id가 'job' 고정 = 학번당 1번)
 *   adminLog/{id}                     직접 지급·취소 기록장(추가만 가능)    운영진만
 *   settings/ranking                  { includeJob } 알바 코인을 랭킹에 넣을지 운영진만
 *   students/{학번}/vouchers/{코드}   교환권(코드 = 바코드 값)           본인·운영진
 *   public/ranking                    { rows: [{ rank, nickname, total }] } 모두 읽기
 *   settings/bannedWords              { words: [], allow: [] }         모두 읽기·운영진
 *   settings/menus                    { items: { 메뉴id: { name, cost, enabled, order, components } } } 모두 읽기·운영진
 *   inventory/{품목id}                { name, qty, order, lastSid, lastCode } 재고 품목. 모두 읽기·교환 때 규칙대로 차감
 *   students/{학번}/meta/exchange      { code } 교환 잠금(학번당 1번). 취소하면 운영진이 지움
 */

export type RankingRow = { rank: number; nickname: string; total: number }

/** 교환권에는 메뉴 이름도 같이 저장합니다(나중에 메뉴를 지워도 교환권에 이름이 남도록). */
export type StoredVoucher = TaskVoucher & { menuName?: string; usedAt?: Timestamp | null; components?: Components }

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** 바코드에 쓸 교환권 코드: 헷갈리는 글자(0, O, 1, I, L)를 뺀 8글자 */
export function newVoucherCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return [...bytes].map((byte) => CODE_CHARS[byte % CODE_CHARS.length]).join('')
}

/** 학번은 경로(students/{학번}/...)에 있으므로 문서에서 꺼내 붙입니다. */
function withStudent<T>(snapshot: QuerySnapshot<DocumentData>): T[] {
  return snapshot.docs.map((item) => ({ ...item.data(), id: item.id, studentId: item.ref.parent.parent?.id ?? '' }) as T)
}

// ───── 학생 본인 데이터 ─────

export function useStudentData(studentId: string | null) {
  const [data, setData] = useState<{ requests: CoinRequest[]; grants: CoinGrant[]; vouchers: StoredVoucher[]; grantsLoaded: boolean }>({ requests: [], grants: [], vouchers: [], grantsLoaded: false })
  useEffect(() => {
    setData({ requests: [], grants: [], vouchers: [], grantsLoaded: false })
    if (!studentId) return
    const base = ['students', studentId] as const
    const stop = [
      onSnapshot(collection(db, ...base, 'requests'), (snap) => setData((d) => ({ ...d, requests: withStudent<CoinRequest>(snap) })), () => undefined),
      onSnapshot(collection(db, ...base, 'grants'), (snap) => setData((d) => ({ ...d, grants: withStudent<CoinGrant>(snap), grantsLoaded: !snap.metadata.fromCache })), () => undefined),
      onSnapshot(collection(db, ...base, 'vouchers'), (snap) => setData((d) => ({ ...d, vouchers: withStudent<StoredVoucher>(snap) })), () => undefined),
    ]
    return () => stop.forEach((unsubscribe) => unsubscribe())
  }, [studentId])
  return data
}

// ───── 운영진 전체 데이터 ─────

export function useAdminData(enabled: boolean) {
  const empty = { requests: [] as CoinRequest[], grants: [] as CoinGrant[], vouchers: [] as StoredVoucher[], accounts: [] as Account[], roster: [] as RosterEntry[], grantsLoaded: false, vouchersLoaded: false, accountsLoaded: false }
  const [data, setData] = useState(empty)
  useEffect(() => {
    setData(empty)
    if (!enabled) return
    const stop = [
      onSnapshot(collectionGroup(db, 'requests'), (snap) => setData((d) => ({ ...d, requests: withStudent<CoinRequest>(snap) })), () => undefined),
      onSnapshot(collectionGroup(db, 'grants'), (snap) => setData((d) => ({ ...d, grants: withStudent<CoinGrant>(snap), grantsLoaded: true })), () => undefined),
      onSnapshot(collectionGroup(db, 'vouchers'), (snap) => setData((d) => ({ ...d, vouchers: withStudent<StoredVoucher>(snap), vouchersLoaded: true })), () => undefined),
      onSnapshot(collection(db, 'accounts'), (snap) => setData((d) => ({ ...d, accounts: snap.docs.map((item) => ({ studentId: item.id, name: item.data().name, nickname: item.data().nickname })), accountsLoaded: true })), () => undefined),
      onSnapshot(collection(db, 'roster'), (snap) => setData((d) => ({ ...d, roster: snap.docs.map((item) => ({ studentId: item.id, name: item.data().name })) })), () => undefined),
    ]
    return () => stop.forEach((unsubscribe) => unsubscribe())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])
  return data
}

// ───── 모두 읽는 데이터 ─────

export function useRanking(): RankingRow[] {
  return useRankingState().rows
}

/** 랭킹과 함께 "서버에서 한 번이라도 읽었는지"를 돌려줍니다(읽기 전 빈 값으로 덮어쓰지 않으려고). */
export function useRankingState(): { rows: RankingRow[]; loaded: boolean } {
  const [state, setState] = useState<{ rows: RankingRow[]; loaded: boolean }>({ rows: [], loaded: false })
  useEffect(() => onSnapshot(doc(db, 'public', 'ranking'), (snap) => setState({ rows: (snap.data()?.rows as RankingRow[]) ?? [], loaded: true }), () => setState({ rows: [], loaded: false })), [])
  return state
}

type MenuDoc = { name: string; cost: number; enabled: boolean; order: number; components?: Components }

/** 운영진 메뉴: 가격과 구성품(재고 품목 id → 개수). 재고 수량은 품목(inventory)에만 있습니다. */
export type StoreMenu = SnackMenu & { components: Components }

/** 서버에 메뉴가 없을 때 화면에 보일 기본 메뉴(구성품이 없어 모두 품절로 보임). */
const FALLBACK_MENUS: StoreMenu[] = DEMO_MENUS.map((menu) => ({ ...menu, components: {} }))

/**
 * 간식 메뉴(운영진이 추가·삭제·판매 중지). enabled가 false면 판매 중지라 교환할 수 없습니다.
 * 재고 품절은 여기서가 아니라 화면에서 품목 재고와 함께 계산합니다(stockRules.withStock).
 * status: 'loading' = 아직 서버에서 못 읽음, 'missing' = 서버에 메뉴가 정말 없음, 'ready' = 읽음.
 */
export function useMenus(): { menus: StoreMenu[]; ready: boolean; status: 'loading' | 'missing' | 'ready' } {
  const [state, setState] = useState<{ menus: StoreMenu[]; status: 'loading' | 'missing' | 'ready' }>({ menus: FALLBACK_MENUS, status: 'loading' })
  useEffect(() => onSnapshot(doc(db, 'settings', 'menus'), (snap) => {
    const items = snap.data()?.items as Record<string, MenuDoc> | undefined
    if (!items) {
      // 인터넷이 끊겨 기기 안의 임시 값만 본 경우(fromCache)는 "없음"으로 판단하지 않습니다.
      if (!snap.metadata.fromCache) setState({ menus: FALLBACK_MENUS, status: 'missing' })
      return
    }
    const menus = Object.entries(items)
      .sort(([, a], [, b]) => a.order - b.order)
      .map(([id, item]) => ({ id, name: item.name, cost: item.cost, enabled: item.enabled, components: item.components ?? {} }))
    setState({ menus, status: 'ready' })
  }, () => setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'loading' }))), [])
  return { menus: state.menus, ready: state.status === 'ready', status: state.status }
}

export async function saveMenus(menus: StoreMenu[]): Promise<void> {
  const items = Object.fromEntries(menus.map((menu, order) => [menu.id, { name: menu.name, cost: menu.cost, enabled: menu.enabled, order, components: menu.components }]))
  await setDoc(doc(db, 'settings', 'menus'), { items })
}

// ───── 재고 품목 ─────

/** 재고 품목(inventory/{품목id}): 모두 읽을 수 있고(품절 표시), 수량은 교환할 때 학생 기기가 규칙대로만 줄일 수 있습니다. */
export function useInventory(enabled = true): { items: StockItem[]; ready: boolean } {
  const [state, setState] = useState<{ items: StockItem[]; ready: boolean }>({ items: [], ready: false })
  useEffect(() => !enabled ? undefined : onSnapshot(collection(db, 'inventory'), (snap) => {
    if (snap.metadata.fromCache && snap.empty) return
    const items = snap.docs
      .map((item) => ({ id: item.id, name: String(item.data().name ?? ''), qty: Number(item.data().qty ?? 0), order: Number(item.data().order ?? 0) }))
      .sort((a, b) => a.order - b.order)
    setState({ items, ready: true })
  }, () => undefined), [enabled])
  return state
}

export function newItemId(): string {
  return `item-${Date.now().toString(36)}`
}

export async function addStockItem(name: string, qty: number, order: number): Promise<void> {
  await setDoc(doc(db, 'inventory', newItemId()), { name, qty, order })
}

/** 수량 늘리기/줄이기(+3, -1 등). 동시에 학생이 교환해도 꼬이지 않게 트랜잭션으로 읽고 씁니다. 0보다 작아지면 false. */
export async function adjustStockQty(itemId: string, delta: number): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'inventory', itemId)
    const snap = await tx.get(ref)
    const next = Number(snap.data()?.qty ?? 0) + delta
    if (!snap.exists() || next < 0) return false
    tx.update(ref, { qty: next })
    return true
  })
}

/** 실제로 센 수량으로 바로 맞추기(축제 시작 전·재고 확인 뒤에 씁니다). */
export async function setStockQty(itemId: string, qty: number): Promise<void> {
  await updateDoc(doc(db, 'inventory', itemId), { qty })
}

export async function removeStockItem(itemId: string): Promise<void> {
  await deleteDoc(doc(db, 'inventory', itemId))
}

/** [축제 기본 구성 넣기]: 품목 5개(수량 0)와 메뉴 6개로 채웁니다. 이미 있는 메뉴 목록은 이 구성으로 바뀝니다. */
export async function seedFestivalStock(): Promise<void> {
  const batch = writeBatch(db)
  FESTIVAL_ITEMS.forEach((item) => batch.set(doc(db, 'inventory', item.id), { name: item.name, qty: item.qty, order: item.order }))
  OLD_FESTIVAL_ITEM_IDS.forEach((id) => batch.delete(doc(db, 'inventory', id)))
  batch.set(doc(db, 'settings', 'menus'), { items: Object.fromEntries(FESTIVAL_MENUS.map((menu, order) => [menu.id, { name: menu.name, cost: menu.cost, enabled: menu.enabled, order, components: menu.components }])) })
  await batch.commit()
}

// ───── 교환과 교환 취소 ─────

/** 학번당 교환 1번을 서버에서 지키는 잠금 문서(students/{학번}/meta/exchange = { code }). 운영진이 교환을 취소하면 지워집니다. */
function exchangeLockRef(studentId: string) {
  return doc(db, 'students', studentId, 'meta', 'exchange')
}

class StopExchange extends Error {
  constructor(readonly reason: 'already' | 'soldout' | 'used' | 'cancelled' | 'missing', readonly item?: string) {
    super(reason)
  }
}

export type ExchangeResult = { ok: true; code: string } | { ok: false; reason: 'already' | 'soldout' | 'failed'; item?: string }

/**
 * 교환: 잠금 확인 → 구성품 재고 확인 → 교환권 만들기 + 잠금 + 구성품 재고 차감을 트랜잭션 한 번으로 합니다.
 * 여러 명이 동시에 눌러도 트랜잭션이 다시 읽고 다시 계산해서 재고가 0 아래로 내려가지 않고,
 * 같은 학번 두 기기에서 동시에 눌러도 잠금 때문에 교환권은 한 장만 생깁니다(보안 규칙도 같은 걸 확인).
 */
export async function exchangeVoucher(studentId: string, menu: StoreMenu, triesLeft = 2): Promise<ExchangeResult> {
  const uid = auth.currentUser?.uid ?? ''
  const lockRef = exchangeLockRef(studentId)
  const parts = Object.entries(menu.components)
  try {
    const code = await runTransaction(db, async (tx) => {
      if ((await tx.get(lockRef)).exists()) throw new StopExchange('already')
      const stock: number[] = []
      for (const [itemId, count] of parts) {
        const snap = await tx.get(doc(db, 'inventory', itemId))
        const qty = Number(snap.data()?.qty ?? 0)
        if (!snap.exists() || qty < count) throw new StopExchange('soldout', String(snap.data()?.name ?? itemId))
        stock.push(qty)
      }
      if (parts.length === 0) throw new StopExchange('soldout')
      const next = newVoucherCode()
      tx.set(doc(db, 'students', studentId, 'vouchers', next), { menuId: menu.id, menuName: menu.name, cost: menu.cost, status: 'issued', uid, components: menu.components })
      tx.set(lockRef, { code: next })
      parts.forEach(([itemId, count], index) => tx.update(doc(db, 'inventory', itemId), { qty: stock[index]! - count, lastSid: studentId, lastCode: next }))
      return next
    })
    return { ok: true, code }
  } catch (error) {
    if (error instanceof StopExchange && (error.reason === 'already' || error.reason === 'soldout')) return { ok: false, reason: error.reason, item: error.item }
    // 거의 동시에 두 번 눌러서 서버가 뒤의 요청을 막은 경우: 이미 교환 잠금이 있으면 "이미 교환함"으로 안내합니다.
    try {
      if ((await getDoc(lockRef)).exists()) return { ok: false, reason: 'already' }
    } catch {
      // 잠금 확인도 못 하면 아래 '다시 눌러 주세요' 안내를 씁니다.
    }
    // 여러 명이 같은 순간에 같은 품목을 바꾸면 규칙이 늦은 쪽을 막을 수 있어서, 잠깐 쉬었다가 최신 재고로 다시 해 봅니다.
    if (triesLeft > 0) {
      await new Promise((resolve) => setTimeout(resolve, 200 + Math.random() * 400))
      return exchangeVoucher(studentId, menu, triesLeft - 1)
    }
    return { ok: false, reason: 'failed' }
  }
}

export type CancelResult = { ok: true } | { ok: false; reason: 'used' | 'cancelled' | 'missing' | 'failed' }

/**
 * 운영진 교환 취소: 교환권을 "취소됨"으로 바꾸고, 교환권에 적힌 구성품만큼 재고를 되돌리고, 교환 잠금을 풀어 다시 교환할 수 있게 합니다.
 * 코인은 잔액 계산(3번 학생 함수)이 취소된 교환권을 빼고 계산하므로 저절로 돌아갑니다.
 * 이미 사용한 교환권은 취소하지 않습니다(보안 규칙도 "아직 안 쓴 교환권만 바꿀 수 있음"으로 막음).
 */
export async function cancelExchange(studentId: string, code: string): Promise<CancelResult> {
  const voucherRef = doc(db, 'students', studentId, 'vouchers', code)
  const lockRef = exchangeLockRef(studentId)
  try {
    await runTransaction(db, async (tx) => {
      const voucher = await tx.get(voucherRef)
      if (!voucher.exists()) throw new StopExchange('missing')
      const status = voucher.data().status
      if (status === 'used') throw new StopExchange('used')
      if (status === 'cancelled') throw new StopExchange('cancelled')
      const lock = await tx.get(lockRef)
      const parts = Object.entries((voucher.data().components ?? {}) as Components)
      const stock = await Promise.all(parts.map(([itemId]) => tx.get(doc(db, 'inventory', itemId))))
      tx.update(voucherRef, { status: 'cancelled', cancelledAt: serverTimestamp() })
      parts.forEach(([itemId, count], index) => {
        const snap = stock[index]!
        if (snap.exists()) tx.update(doc(db, 'inventory', itemId), { qty: Number(snap.data().qty ?? 0) + count })
      })
      if (lock.exists() && lock.data().code === code) tx.delete(lockRef)
    })
    return { ok: true }
  } catch (error) {
    if (error instanceof StopExchange && (error.reason === 'used' || error.reason === 'cancelled' || error.reason === 'missing')) return { ok: false, reason: error.reason }
    return { ok: false, reason: 'failed' }
  }
}

/** 메뉴별로 지금까지 발급된 교환권 수(사용한 것 포함, 취소된 것 제외). */
export function countIssuedByMenu(vouchers: StoredVoucher[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const voucher of vouchers) {
    if (voucher.status !== 'cancelled') counts[voucher.menuId] = (counts[voucher.menuId] ?? 0) + 1
  }
  return counts
}

export function newMenuId(): string {
  return `menu-${Date.now().toString(36)}`
}

export function useBannedWords(): string[] {
  return useBannedWordsState().words
}

/**
 * 금지어·허용 단어와 함께 "서버에서 읽었는지"를 돌려줍니다(읽기 전에 추가하면 기존 목록을 덮어쓰므로).
 * 허용 단어(allow): 금지어가 우연히 들어 있는 멀쩡한 낱말(예: 무지개색, 시발점). 검사 전에 닉네임에서 빼고 봅니다.
 */
export function useBannedWordsState(): { words: string[]; allow: string[]; loaded: boolean } {
  const [state, setState] = useState<{ words: string[]; allow: string[]; loaded: boolean }>({ words: [], allow: [], loaded: false })
  useEffect(() => onSnapshot(doc(db, 'settings', 'bannedWords'), (snap) => {
    if (!snap.exists() && snap.metadata.fromCache) return
    setState({ words: (snap.data()?.words as string[]) ?? [], allow: (snap.data()?.allow as string[]) ?? [], loaded: true })
  }, () => setState((current) => ({ ...current }))), [])
  return state
}

// ───── 학생 등록 / 다시 들어오기 / 닉네임 ─────

export type EnterOutcome = { ok: true; account: Account; kind: 'new' | 'reenter' } | { ok: false; message: string }

const ROSTER_MISMATCH = '명단에 없는 학번이거나 이름이 달라요. 운영진에게 물어보세요.'

/** 닉네임이 이미 쓰이는지: 없는 닉네임 문서만 읽을 수 있게 규칙을 만들어, 읽기가 막히면 "이미 있음"으로 봅니다. */
export async function isNicknameTaken(nickname: string, ownStudentId?: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'nicknames', normalizeForCheck(nickname)))
    return snap.exists() && snap.data().studentId !== ownStudentId
  } catch {
    return true
  }
}

/** checkNewNickname: 처음 등록할 때만 부르는 닉네임 검사(금지어·길이·중복). 문제가 있으면 안내 문구를 돌려줍니다. */
export async function enterStudent(
  input: { studentId: string; name: string; nickname: string },
  checkNewNickname: (nickname: string) => Promise<string | null>,
): Promise<EnterOutcome> {
  const uid = auth.currentUser?.uid
  if (!uid) return { ok: false, message: '연결 중이에요. 잠시 뒤 다시 눌러 주세요.' }
  const { studentId, name, nickname } = input
  const accountRef = doc(db, 'accounts', studentId)

  // 1) 이미 등록된 학번인지: 없는 계정·내 계정만 읽을 수 있고, 남의 계정은 읽기가 막힙니다.
  let registeredByOther = false
  try {
    const snap = await getDoc(accountRef)
    if (snap.exists()) {
      const data = snap.data()
      if (data.name !== name) return { ok: false, message: ROSTER_MISMATCH }
      return { ok: true, kind: 'reenter', account: { studentId, name: data.name, nickname: data.nickname } }
    }
  } catch {
    registeredByOther = true
  }

  // 2) 다시 들어오기: 다른 기기에서 등록한 학번 → 학번·이름이 명단과 맞으면 이 기기로 옮깁니다(규칙이 이름 확인).
  if (registeredByOther) {
    try {
      // 학번·이름 확인서(claims)를 만들고 같은 요청에서 계정을 이 기기로 옮깁니다. 이름이 틀리면 규칙이 둘 다 막습니다.
      const claimRef = doc(collection(db, 'claims'))
      const batch = writeBatch(db)
      batch.set(claimRef, { studentId, name, uid })
      batch.update(accountRef, { uid, claimId: claimRef.id })
      await batch.commit()
      const data = (await getDoc(accountRef)).data()!
      await updateDoc(doc(db, 'nicknames', data.nicknameKey), { uid })
      return { ok: true, kind: 'reenter', account: { studentId, name: data.name, nickname: data.nickname } }
    } catch {
      return { ok: false, message: ROSTER_MISMATCH }
    }
  }

  // 3) 처음 등록: 계정과 닉네임 문서를 한 번에 만듭니다(닉네임이 동시에 겹치면 한쪽만 성공).
  const problem = await checkNewNickname(nickname)
  if (problem) return { ok: false, message: problem }
  const nicknameKey = normalizeForCheck(nickname)
  const batch = writeBatch(db)
  batch.set(accountRef, { uid, name, nickname, nicknameKey })
  batch.set(doc(db, 'nicknames', nicknameKey), { studentId, uid })
  try {
    await batch.commit()
    return { ok: true, kind: 'new', account: { studentId, name, nickname } }
  } catch {
    if (await isNicknameTaken(nickname, studentId)) return { ok: false, message: '이미 다른 학생이 쓰는 닉네임이에요. 다른 닉네임을 정해 주세요.' }
    return { ok: false, message: ROSTER_MISMATCH }
  }
}

/**
 * 이 기기에 저장해 둔 학번이 여전히 내 계정인지 확인합니다(새로고침 후 자동으로 들어오기).
 * null = 내 계정이 아님, 'offline' = 인터넷이 불안해서 확인하지 못함(저장된 학번을 지우면 안 됨).
 */
export async function loadOwnAccount(studentId: string): Promise<Account | null | 'offline'> {
  try {
    const snap = await getDoc(doc(db, 'accounts', studentId))
    if (!snap.exists() || snap.data().uid !== auth.currentUser?.uid) return null
    return { studentId, name: snap.data().name, nickname: snap.data().nickname }
  } catch (error) {
    // 다른 기기로 옮겨 간 계정은 규칙이 읽기를 막습니다. 그 밖의 오류는 인터넷 문제입니다.
    return (error as { code?: string }).code === 'permission-denied' ? null : 'offline'
  }
}

export async function renameStudent(account: Account, nickname: string): Promise<string | null> {
  const uid = auth.currentUser?.uid
  if (!uid) return '연결 중이에요. 잠시 뒤 다시 눌러 주세요.'
  const oldKey = normalizeForCheck(account.nickname)
  const newKey = normalizeForCheck(nickname)
  if (oldKey === newKey) {
    await updateDoc(doc(db, 'accounts', account.studentId), { nickname, nicknameKey: newKey })
    return null
  }
  const batch = writeBatch(db)
  batch.set(doc(db, 'nicknames', newKey), { studentId: account.studentId, uid })
  batch.delete(doc(db, 'nicknames', oldKey))
  batch.update(doc(db, 'accounts', account.studentId), { nickname, nicknameKey: newKey })
  try {
    await batch.commit()
    return null
  } catch {
    return (await isNicknameTaken(nickname, account.studentId)) ? '이미 다른 학생이 쓰는 닉네임이에요. 다른 닉네임을 정해 주세요.' : '닉네임을 바꾸지 못했어요. 다시 해 주세요.'
  }
}

// ───── 학생 쓰기: 신청, 교환권 ─────

/** 2번 학생 함수가 만든 새 신청을 저장합니다(번호는 겹치지 않게 Firestore가 새로 정함). */
export async function saveNewRequest(studentId: string, request: CoinRequest): Promise<void> {
  const ref = doc(collection(db, 'students', studentId, 'requests'))
  await setDoc(ref, { claimedAmount: request.claimedAmount, status: 'pending', uid: auth.currentUser?.uid ?? '' })
}

// ───── 운영진 쓰기 ─────

/** 4번 학생 함수의 승인/거절 결과에서 바뀐 신청과 새 지급만 저장합니다. */
export async function saveResolution(before: { requests: CoinRequest[]; grants: CoinGrant[] }, after: { requests: CoinRequest[]; grants: CoinGrant[] }): Promise<void> {
  const batch = writeBatch(db)
  for (const request of after.requests) {
    const old = before.requests.find((item) => item.id === request.id)
    if (old && (old.status !== request.status || old.approvedAmount !== request.approvedAmount)) {
      batch.update(doc(db, 'students', request.studentId, 'requests', request.id), {
        status: request.status,
        ...(request.approvedAmount !== undefined ? { approvedAmount: request.approvedAmount } : {}),
      })
    }
  }
  for (const grant of after.grants.filter((item) => !before.grants.some((old) => old.id === item.id))) {
    batch.set(doc(collection(db, 'students', grant.studentId, 'grants')), { requestId: grant.requestId, amount: grant.amount })
  }
  await batch.commit()
}

/**
 * 운영진이 학번으로 코인을 바로 지급합니다. 신청 없이 지급이라 requestId는 'direct'로 표시합니다.
 * kind: 'job'(알바 보상, 학번당 1번) / 'etc'(기타). by: 지급한 사람이 직접 적은 이름(운영진 계정은 하나라 로그인으로는 구분 못 함).
 */
export type DirectGrant = CoinGrant & { note?: string; at?: Timestamp | null; kind?: GrantKind; by?: string }

/**
 * 직접 지급 + 기록장(adminLog) 한 줄을 한 번에 저장합니다(둘 다 되거나 둘 다 안 됨).
 * 알바는 고정 이름(grants/job)이라 이미 있으면 보안 규칙이 막고, 그러면 기록장에도 안 남습니다.
 */
export async function grantCoinsDirect(studentId: string, amount: number, note: string, kind: GrantKind, by: string): Promise<void> {
  const grants = collection(db, 'students', studentId, 'grants')
  const batch = writeBatch(db)
  batch.set(kind === 'job' ? doc(grants, JOB_GRANT_ID) : doc(grants), { requestId: 'direct', amount, note, kind, by, at: serverTimestamp() })
  batch.set(doc(collection(db, 'adminLog')), { action: 'grant', studentId, amount, kind, note, by, at: serverTimestamp() })
  await batch.commit()
}

/**
 * 잘못 지급했을 때 직접 지급 하나를 지웁니다(신청으로 받은 코인은 지울 수 없게 화면에서 막아 둠).
 * 지급은 지워져도 기록장에는 "취소" 한 줄이 남습니다. 알바를 취소하면 그 학번에 다시 줄 수 있습니다.
 */
export async function cancelDirectGrant(grant: DirectGrant, by: string): Promise<void> {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'students', grant.studentId, 'grants', grant.id))
  batch.set(doc(collection(db, 'adminLog')), { action: 'cancel', studentId: grant.studentId, amount: grant.amount, kind: isJobGrant(grant) ? 'job' : 'etc', note: grant.note ?? '', by, at: serverTimestamp() })
  await batch.commit()
}

/** 지급·취소 기록장 한 줄. 운영진만 읽고, 추가만 되고 고치거나 지울 수 없습니다(보안 규칙). */
export type AdminLogRow = { id: string; action: 'grant' | 'cancel'; studentId: string; amount: number; kind: GrantKind; note: string; by: string; at: Timestamp | null }

/** 기록장(최근 것부터). 운영진 화면에서만 켭니다. */
export function useAdminLog(enabled: boolean): AdminLogRow[] {
  const [rows, setRows] = useState<AdminLogRow[]>([])
  useEffect(() => {
    setRows([])
    if (!enabled) return
    return onSnapshot(query(collection(db, 'adminLog'), orderBy('at', 'desc'), limit(500)), (snap) => setRows(snap.docs.map((item) => ({ ...item.data(), id: item.id }) as AdminLogRow)), () => undefined)
  }, [enabled])
  return rows
}

/**
 * 랭킹 설정(settings/ranking). includeJob: 알바 코인을 랭킹에 넣을지. 문서가 없으면 "뺌"(기본값).
 * loaded: 서버에서 읽은 뒤에만 랭킹을 저장해서, 읽기 전 값으로 랭킹이 잘못 덮이지 않게 합니다.
 */
export function useRankingSettings(enabled: boolean): { includeJob: boolean; loaded: boolean } {
  const [state, setState] = useState({ includeJob: false, loaded: false })
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(doc(db, 'settings', 'ranking'), (snap) => {
      if (!snap.exists() && snap.metadata.fromCache) return
      setState({ includeJob: snap.data()?.includeJob === true, loaded: true })
    }, () => undefined)
  }, [enabled])
  return state
}

export async function saveRankingSettings(includeJob: boolean): Promise<void> {
  await setDoc(doc(db, 'settings', 'ranking'), { includeJob })
}

/** 6번 학생 함수의 사용 처리 결과에서 상태가 바뀐 교환권만 저장합니다. */
export async function saveVoucherUse(before: TaskVoucher[], after: TaskVoucher[]): Promise<void> {
  const batch = writeBatch(db)
  for (const voucher of after) {
    const old = before.find((item) => item.id === voucher.id)
    // 사용 처리한 시각(서버 시계)을 같이 남겨 운영진 화면의 "최근 스캔 기록"에 씁니다.
    if (old && old.status !== voucher.status) batch.update(doc(db, 'students', voucher.studentId, 'vouchers', voucher.id), { status: voucher.status, ...(voucher.status === 'used' ? { usedAt: serverTimestamp() } : {}) })
  }
  await batch.commit()
}

export async function saveRanking(rows: RankingRow[]): Promise<void> {
  await setDoc(doc(db, 'public', 'ranking'), { rows })
}

/** 명단 저장. Firestore는 한 번에 500개까지만 쓸 수 있어서 400명씩 나눠 저장합니다(전교생 PDF를 한꺼번에 넣어도 됨). */
export async function saveRoster(entries: RosterEntry[]): Promise<void> {
  for (let start = 0; start < entries.length; start += 400) {
    const batch = writeBatch(db)
    entries.slice(start, start + 400).forEach((entry) => batch.set(doc(db, 'roster', entry.studentId), { name: entry.name }))
    await batch.commit()
  }
}

export async function removeRoster(studentId: string): Promise<void> {
  await deleteDoc(doc(db, 'roster', studentId))
}

/** 문서들을 400개씩 나눠 지웁니다(Firestore는 한 번에 500개까지만 쓸 수 있음). 지운 개수를 돌려줍니다. */
async function deleteAll(refs: DocumentReference[]): Promise<number> {
  for (let start = 0; start < refs.length; start += 400) {
    const batch = writeBatch(db)
    refs.slice(start, start + 400).forEach((ref) => batch.delete(ref))
    await batch.commit()
  }
  return refs.length
}

/** 한 학생의 계정·랭킹 닉네임·코인 신청·지급·교환권 문서 위치를 모읍니다. */
async function studentRefs(studentId: string): Promise<DocumentReference[]> {
  const refs: DocumentReference[] = []
  for (const sub of ['requests', 'grants', 'vouchers', 'meta']) {
    const snap = await getDocs(collection(db, 'students', studentId, sub))
    refs.push(...snap.docs.map((item) => item.ref))
  }
  const account = await getDoc(doc(db, 'accounts', studentId))
  if (account.exists()) {
    const key = account.data().nicknameKey as string | undefined
    if (key) refs.push(doc(db, 'nicknames', key))
    refs.push(account.ref)
  }
  return refs
}

/**
 * 초기화(한 학생): 명단(학번·이름)은 두고 계정·랭킹 닉네임·코인 신청·지급·교환권을 지웁니다.
 * 학생은 같은 학번으로 처음부터 다시 등록할 수 있습니다. 운영진이 버튼을 눌러 확인한 뒤에만 부릅니다.
 * claims(다시 들어오기 확인서)는 보안 규칙상 지울 수 없어 남지만, 계정이 없으면 쓰이지 않습니다.
 */
export async function resetStudent(studentId: string): Promise<number> {
  return deleteAll(await studentRefs(studentId))
}

/** 학번 지우기(한 학생): 초기화에 더해 명단(학번·이름)까지 지웁니다. 잘못 들어간 학번을 없앨 때 씁니다. */
export async function removeStudentRecords(studentId: string): Promise<number> {
  const refs = await studentRefs(studentId)
  const roster = await getDoc(doc(db, 'roster', studentId))
  if (roster.exists()) refs.push(roster.ref)
  return deleteAll(refs)
}

/**
 * 전체 초기화: 명단은 두고 모든 학생의 계정·랭킹 닉네임·코인 신청·지급·교환권을 지웁니다(리허설 뒤 축제 전에).
 * 랭킹 화면도 비웁니다. 간식 메뉴와 명단은 그대로입니다.
 */
export async function resetAllStudents(): Promise<number> {
  const refs: DocumentReference[] = []
  for (const name of ['requests', 'grants', 'vouchers', 'meta']) refs.push(...(await getDocs(collectionGroup(db, name))).docs.map((item) => item.ref))
  refs.push(...(await getDocs(collection(db, 'nicknames'))).docs.map((item) => item.ref))
  refs.push(...(await getDocs(collection(db, 'accounts'))).docs.map((item) => item.ref))
  const count = await deleteAll(refs)
  await setDoc(doc(db, 'public', 'ranking'), { rows: [] })
  return count
}

// merge: 금지어를 저장해도 허용 단어가, 허용 단어를 저장해도 금지어가 지워지지 않게 합니다.
export async function saveBannedWords(words: string[]): Promise<void> {
  await setDoc(doc(db, 'settings', 'bannedWords'), { words }, { merge: true })
}

export async function saveAllowWords(allow: string[]): Promise<void> {
  await setDoc(doc(db, 'settings', 'bannedWords'), { allow }, { merge: true })
}

// ───── 공지 한 줄 ─────

/**
 * 손님 화면·순위판 공지. 모두 읽고 운영진만 쓰는 settings/bannedWords 문서의 notice 칸에 저장합니다
 * (새 문서를 만들면 보안 규칙을 다시 게시해야 해서, 규칙이 이미 맞는 문서를 같이 씁니다).
 */
export function useNotice(): { text: string; loaded: boolean } {
  const [state, setState] = useState({ text: '', loaded: false })
  useEffect(() => onSnapshot(doc(db, 'settings', 'bannedWords'), (snap) => {
    if (!snap.exists() && snap.metadata.fromCache) return
    setState({ text: String(snap.data()?.notice ?? ''), loaded: true })
  }, () => undefined), [])
  return state
}

export async function saveNotice(notice: string): Promise<void> {
  await setDoc(doc(db, 'settings', 'bannedWords'), { notice }, { merge: true })
}

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('firebase/firestore', async () => (await import('../test/fakeFirestore')).firestoreModule)
vi.mock('../firebase', async () => {
  const { fake } = await import('../test/fakeFirestore')
  return { db: {}, auth: { get currentUser() { return { uid: fake.user.uid } } } }
})

import { fake, listDocs, putDoc, readDoc, resetFake } from '../test/fakeFirestore'
import { cancelExchange, exchangeVoucher, saveVoucherUse, seedFestivalStock, setStockQty, type StoreMenu } from '../data/store'
import { checkComponents, FESTIVAL_MENUS, menuAvailability, withStock, type StockItem } from './stockRules'

/**
 * 재고 품목·교환 잠금·교환 취소 테스트(가짜 Firestore가 firestore.rules와 같은 뜻으로 검사).
 * 학생 10101(기기 student-a), 10102(기기 student-b)
 */
const menu = (id: string): StoreMenu => ({ ...FESTIVAL_MENUS.find((item) => item.id === id)! })
const qty = (itemId: string) => Number(readDoc(`inventory/${itemId}`)?.qty)
const vouchersOf = (sid: string) => listDocs(`students/${sid}/vouchers/`)
const items = (): StockItem[] => listDocs('inventory/').map(({ path, data }) => ({ id: path.split('/')[1]!, name: String(data.name), qty: Number(data.qty), order: Number(data.order) }))
const asAdmin = () => { fake.user = { uid: 'admin', admin: true } }
const asStudent = (uid = 'student-a') => { fake.user = { uid, admin: false } }

/** 3번 학생 함수(calculateCoinBalance)의 약속과 같은 계산: 받은 코인 − 취소 안 된 교환권 가격 */
const balance = (sid: string) => {
  const earned = listDocs(`students/${sid}/grants/`).reduce((sum, { data }) => sum + Number(data.amount), 0)
  const spent = vouchersOf(sid).filter(({ data }) => data.status !== 'cancelled').reduce((sum, { data }) => sum + Number(data.cost), 0)
  return earned - spent
}

beforeEach(async () => {
  resetFake()
  asAdmin()
  await seedFestivalStock()
  for (const id of ['small-popcorn', 'taste-popcorn', 'drink', 'dokdo-memo', 'dokdo-eraser']) await setStockQty(id, 5)
  putDoc('accounts/10101', { uid: 'student-a', name: '가', nickname: '하나' })
  putDoc('accounts/10102', { uid: 'student-b', name: '나', nickname: '둘' })
  putDoc('students/10101/grants/g1', { requestId: 'r-1', amount: 10 })
  putDoc('students/10102/grants/g1', { requestId: 'r-2', amount: 10 })
  asStudent()
})

describe('구성품 4종류', () => {
  it('풀세트(4종류)는 등록 가능하고 5종류는 막는다', () => {
    expect(checkComponents(menu('full-set').components)).toBeNull()
    expect(checkComponents({ a: 1, b: 1, c: 1, d: 1, e: 1 })).toMatch(/4종류까지/)
  })
})

describe('교환하면 구성품 재고가 함께 줄어든다', () => {
  it('풀세트 교환 시 팝콘 봉투 2개와 음료·지우개·메모지 1개씩이 함께 줄고 나머지는 그대로다', async () => {
    const result = await exchangeVoucher('10101', menu('full-set'))
    expect(result.ok).toBe(true)
    expect([qty('small-popcorn'), qty('drink'), qty('dokdo-eraser'), qty('dokdo-memo')]).toEqual([3, 4, 4, 4])
    expect(qty('taste-popcorn')).toBe(5)
    const [voucher] = vouchersOf('10101')
    expect(voucher?.data).toMatchObject({ menuId: 'full-set', cost: 6, status: 'issued' })
    expect(readDoc('students/10101/meta/exchange')?.code).toBe(voucher?.path.split('/').pop())
    expect(balance('10101')).toBe(4)
  })

  it('규칙 우회: 재고를 안 줄이고 교환권만 만들면 서버가 막는다', async () => {
    const { writeBatch, doc } = await import('firebase/firestore')
    const batch = writeBatch({} as never)
    batch.set(doc({} as never, 'students', '10101', 'vouchers', 'FAKE1234'), { menuId: 'big', menuName: '큰 팝콘', cost: 3, status: 'issued', uid: 'student-a', components: { 'small-popcorn': 2 } })
    batch.set(doc({} as never, 'students', '10101', 'meta', 'exchange'), { code: 'FAKE1234' })
    await expect(batch.commit()).rejects.toMatchObject({ code: 'permission-denied' })
    expect(vouchersOf('10101')).toHaveLength(0)
  })

  it('규칙 우회: 학생 기기가 교환 없이 재고만 줄이면 서버가 막는다', async () => {
    const { updateDoc, doc } = await import('firebase/firestore')
    await expect(updateDoc(doc({} as never, 'inventory', 'drink'), { qty: 0, lastSid: '10101', lastCode: 'NOPE' })).rejects.toMatchObject({ code: 'permission-denied' })
    expect(qty('drink')).toBe(5)
  })
})

describe('서버가 교환을 막았을 때 안내', () => {
  it('메뉴 구성이 서버 메뉴와 다르면 막히고, 잠금이 없으니 "failed"(다시 눌러 주세요)로 안내한다', async () => {
    const tampered = { ...menu('big'), components: { 'small-popcorn': 1 } }
    expect(await exchangeVoucher('10101', tampered)).toEqual({ ok: false, reason: 'failed' })
    expect(vouchersOf('10101')).toHaveLength(0)
    expect(qty('small-popcorn')).toBe(5)
  })
})

describe('운영진 교환 취소', () => {
  it('취소하면 재고와 코인이 돌아오고, 다시 교환할 수 있다', async () => {
    const first = await exchangeVoucher('10101', menu('full-set'))
    expect(first.ok).toBe(true)
    expect(balance('10101')).toBe(4)
    asAdmin()
    const cancel = await cancelExchange('10101', first.ok ? first.code : '')
    expect(cancel).toEqual({ ok: true })
    expect([qty('small-popcorn'), qty('drink'), qty('dokdo-eraser'), qty('dokdo-memo')]).toEqual([5, 5, 5, 5])
    expect(balance('10101')).toBe(10)
    expect(readDoc('students/10101/meta/exchange')).toBeUndefined()
    asStudent()
    const again = await exchangeVoucher('10101', menu('small-set'))
    expect(again.ok).toBe(true)
    expect([qty('small-popcorn'), qty('drink')]).toEqual([4, 4])
    expect(balance('10101')).toBe(6)
  })

  it('사용 완료된 교환권은 취소되지 않고, 재고·코인도 그대로다', async () => {
    const first = await exchangeVoucher('10101', menu('big'))
    const code = first.ok ? first.code : ''
    asAdmin()
    const before = vouchersOf('10101').map(({ path, data }) => ({ ...data, id: path.split('/').pop()!, studentId: '10101' })) as never[]
    await saveVoucherUse(before, before.map((voucher: { id: string }) => (voucher.id === code ? { ...(voucher as object), status: 'used' } : voucher)) as never[])
    expect(readDoc(`students/10101/vouchers/${code}`)?.status).toBe('used')
    expect(await cancelExchange('10101', code)).toEqual({ ok: false, reason: 'used' })
    expect(qty('small-popcorn')).toBe(3)
    expect(balance('10101')).toBe(7)
    expect(readDoc('students/10101/meta/exchange')?.code).toBe(code)
  })

  it('취소가 먼저 되면, 뒤늦은 바코드 사용 처리가 "취소됨"을 덮어쓰지 못한다', async () => {
    const first = await exchangeVoucher('10101', menu('big'))
    const code = first.ok ? first.code : ''
    asAdmin()
    const stale = vouchersOf('10101').map(({ path, data }) => ({ ...data, id: path.split('/').pop()!, studentId: '10101' })) as never[]
    expect(await cancelExchange('10101', code)).toEqual({ ok: true })
    await expect(saveVoucherUse(stale, stale.map((voucher: object) => ({ ...voucher, status: 'used' })) as never[])).rejects.toMatchObject({ code: 'permission-denied' })
    expect(readDoc(`students/10101/vouchers/${code}`)?.status).toBe('cancelled')
  })
})

describe('동시에 누르기', () => {
  it('같은 학번으로 두 기기에서 동시에 눌러도 교환권은 한 장만 나온다', async () => {
    const results = await Promise.all([exchangeVoucher('10101', menu('full-set')), exchangeVoucher('10101', menu('small-set'))])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toEqual([{ ok: false, reason: 'already' }])
    expect(vouchersOf('10101')).toHaveLength(1)
    // 재고는 나온 교환권 한 장만큼만 줄었다
    const used = vouchersOf('10101')[0]!.data.menuId
    expect(qty('drink')).toBe(4)
    expect(qty('small-popcorn')).toBe(used === 'full-set' ? 3 : 4)
  })

  it('큰 팝콘 하나만큼(2봉) 남았을 때 두 학생이 동시에 눌러도 한 명만 받고 재고는 0 아래로 안 내려간다', async () => {
    asAdmin()
    await setStockQty('small-popcorn', 2)
    asStudent()
    const a = exchangeVoucher('10101', menu('big'))
    asStudent('student-b')
    // 가짜 Firestore는 트랜잭션을 시작한 기기로 규칙을 검사합니다.
    const b = exchangeVoucher('10102', menu('big'))
    const results = await Promise.all([a, b])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toEqual([{ ok: false, reason: 'soldout', item: '팝콘 봉투' }])
    expect(qty('small-popcorn')).toBe(0)
    expect(vouchersOf('10101').length + vouchersOf('10102').length).toBe(1)
  })
})

describe('축제 기본 구성', () => {
  it('예전 "큰 팝콘" 품목은 지우고, 팝콘이 1봉 남으면 큰 팝콘이 든 메뉴만 품절이다', async () => {
    asAdmin()
    putDoc('inventory/big-popcorn', { name: '큰 팝콘', qty: 0, order: 1 })
    await seedFestivalStock()
    expect(readDoc('inventory/big-popcorn')).toBeUndefined()
    for (const item of items()) await setStockQty(item.id, 1)
    const soldOut = withStock(FESTIVAL_MENUS, items()).filter((item) => !item.enabled).map((item) => item.id)
    expect(soldOut.sort()).toEqual(['big', 'big-set', 'full-set'])
  })
})

describe('재고 0이면 품절', () => {
  it('지우개가 0개면 지우개가 든 큰 세트·풀세트만 품절로 보인다', async () => {
    asAdmin()
    await setStockQty('dokdo-eraser', 0)
    const shown = withStock(FESTIVAL_MENUS, items())
    const soldOut = shown.filter((item) => !item.enabled).map((item) => item.id)
    expect(soldOut.sort()).toEqual(['big-set', 'full-set'])
    expect(menuAvailability(menu('full-set'), items())).toEqual({ ok: false, reason: '독도 지우개 0개' })
  })

  it('화면을 건너뛰고 품절 메뉴를 교환하려 해도 막히고 재고는 그대로다', async () => {
    asAdmin()
    await setStockQty('dokdo-eraser', 0)
    asStudent()
    expect(await exchangeVoucher('10101', menu('full-set'))).toEqual({ ok: false, reason: 'soldout', item: '독도 지우개' })
    expect([qty('small-popcorn'), qty('drink'), qty('dokdo-memo'), qty('dokdo-eraser')]).toEqual([5, 5, 5, 0])
    expect(vouchersOf('10101')).toHaveLength(0)
  })
})

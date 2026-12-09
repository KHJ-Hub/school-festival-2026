import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 알바 직접 지급 테스트. Firebase 에뮬레이터 대신, firestore.rules와 같은 동작을 흉내 낸 가짜 저장소를 씁니다.
 *  - students/{학번}/grants/job 이 이미 있으면 다시 쓸 수 없다(= 학번당 알바 1번)
 *  - kind가 job인 지급은 이름이 job인 문서로만 만들 수 있다
 *  - 배치는 전부 되거나 전부 안 된다(지급이 막히면 기록장에도 안 남는다)
 */
const h = vi.hoisted(() => {
  const data = new Map<string, Record<string, unknown>>()
  let tick = 0
  let auto = 0
  type Ref = { __doc: string; id: string }
  const docRef = (path: string): Ref => ({ __doc: path, id: path.split('/').pop() ?? '' })
  const denied = () => Object.assign(new Error('permission-denied'), { code: 'permission-denied' })
  const checkRules = (ref: Ref, kind: 'set' | 'delete', value?: Record<string, unknown>) => {
    if (kind === 'set') {
      if (/^students\/[^/]+\/grants\/job$/.test(ref.__doc) && data.has(ref.__doc)) throw denied()
      if (/^students\/[^/]+\/grants\/(?!job$)[^/]+$/.test(ref.__doc) && value?.kind === 'job') throw denied()
      if (ref.__doc.startsWith('adminLog/') && data.has(ref.__doc)) throw denied()
    }
    if (kind === 'delete' && ref.__doc.startsWith('adminLog/')) throw denied()
  }
  return {
    data,
    nextTick: () => ++tick,
    nextId: () => `auto${++auto}`,
    docRef,
    reset: () => { data.clear(); tick = 0; auto = 0 },
    batch: () => {
      const ops: { t: 'set' | 'delete'; ref: Ref; d?: Record<string, unknown> }[] = []
      return {
        set: (ref: Ref, d: Record<string, unknown>) => { ops.push({ t: 'set', ref, d }) },
        delete: (ref: Ref) => { ops.push({ t: 'delete', ref }) },
        commit: async () => {
          for (const op of ops) checkRules(op.ref, op.t, op.d)
          for (const op of ops) {
            if (op.t === 'set') data.set(op.ref.__doc, { ...op.d })
            else data.delete(op.ref.__doc)
          }
        },
      }
    },
  }
})

vi.mock('firebase/firestore', () => {
  const stub = () => vi.fn()
  return {
    collection: (_base: unknown, ...rest: string[]) => ({ __col: rest.join('/') }),
    doc: (base: { __col?: string }, ...rest: string[]) => (base.__col !== undefined ? h.docRef(`${base.__col}/${rest[0] ?? h.nextId()}`) : h.docRef(rest.join('/'))),
    serverTimestamp: () => h.nextTick(),
    writeBatch: () => h.batch(),
    addDoc: stub(), collectionGroup: stub(), deleteDoc: stub(), getDoc: stub(), getDocs: stub(), onSnapshot: stub(),
    setDoc: stub(), updateDoc: stub(), limit: stub(), orderBy: stub(), query: stub(), runTransaction: stub(),
  }
})
vi.mock('../firebase', () => ({ auth: { currentUser: { uid: 'admin-test' } }, db: {} }))

import { cancelDirectGrant, grantCoinsDirect, type DirectGrant } from '../data/store'
import { checkDirectGrant, findJobGrant, grantsForRanking, isJobGrant, type DirectGrantLike } from './jobGrant'

/** 가짜 저장소에서 한 학번의 지급 목록을 화면이 받는 모양으로 꺼냅니다. */
function grantsOf(studentId: string): DirectGrant[] {
  return [...h.data.entries()]
    .filter(([path]) => path.startsWith(`students/${studentId}/grants/`))
    .map(([path, value]) => ({ ...value, id: path.split('/').pop() ?? '', studentId }) as unknown as DirectGrant)
}
const allGrants = () => ['10101', '10102', '10103'].flatMap(grantsOf)
const logRows = () => [...h.data.entries()].filter(([path]) => path.startsWith('adminLog/')).map(([, value]) => value)
const check = (studentId: string, kind: 'job' | 'etc', by = '선생님', grants: DirectGrantLike[] = allGrants()) =>
  checkDirectGrant({ studentId, amount: 3, kind, by, grants, hasName: true })

beforeEach(() => h.reset())

describe('알바 지급은 학번당 1번', () => {
  it('같은 학번에 알바 코인을 두 번 주면 두 번째가 막힌다(화면 검사)', async () => {
    expect(check('10101', 'job').ok).toBe(true)
    await grantCoinsDirect('10101', 3, '', 'job', '선생님')
    const second = check('10101', 'job')
    expect(second.ok).toBe(false)
    expect(second.ok === false && second.message).toMatch(/이미 알바 코인을 받았어요/)
  })

  it('화면 검사를 건너뛰고 저장해도 서버 규칙이 막고, 코인도 기록장도 그대로다', async () => {
    await grantCoinsDirect('10101', 3, '처음', 'job', '선생님')
    await expect(grantCoinsDirect('10101', 5, '두 번째', 'job', '선생님')).rejects.toMatchObject({ code: 'permission-denied' })
    const grants = grantsOf('10101')
    expect(grants).toHaveLength(1)
    expect(grants[0]?.amount).toBe(3)
    expect(logRows()).toHaveLength(1)
  })

  it('알바 종류인데 job 이름이 아닌 문서로는 만들 수 없다(규칙 우회 방지)', async () => {
    const batchLike = async () => {
      const { writeBatch, doc, collection } = await import('firebase/firestore')
      const batch = writeBatch({} as never)
      batch.set(doc(collection({} as never, 'students', '10101', 'grants')), { requestId: 'direct', amount: 9, kind: 'job' })
      await batch.commit()
    }
    await expect(batchLike()).rejects.toMatchObject({ code: 'permission-denied' })
  })

  it('다른 학번에는 알바 코인을 각각 줄 수 있다', async () => {
    await grantCoinsDirect('10101', 3, '', 'job', '선생님')
    expect(check('10102', 'job').ok).toBe(true)
    await grantCoinsDirect('10102', 3, '', 'job', '선생님')
    expect(grantsOf('10102')).toHaveLength(1)
  })

  it('알바 지급을 취소하면 다시 줄 수 있다', async () => {
    await grantCoinsDirect('10101', 3, '', 'job', '선생님')
    const job = grantsOf('10101')[0]!
    await cancelDirectGrant(job, '선생님')
    expect(grantsOf('10101')).toHaveLength(0)
    expect(check('10101', 'job').ok).toBe(true)
    await grantCoinsDirect('10101', 4, '', 'job', '선생님')
    expect(grantsOf('10101')[0]?.amount).toBe(4)
  })

  it('종류가 없는 예전 지급도 메모에 "알바"가 있으면 알바로 보고 막는다', () => {
    const legacy: DirectGrantLike[] = [{ id: 'old1', studentId: '10101', requestId: 'direct', amount: 2, note: '알바 보상' }]
    expect(isJobGrant(legacy[0]!)).toBe(true)
    expect(check('10101', 'job', '선생님', legacy).ok).toBe(false)
    expect(check('10101', 'etc', '선생님', legacy).ok).toBe(true)
  })

  it('신청으로 받은 코인은 메모가 알바여도 알바가 아니다', () => {
    expect(isJobGrant({ id: 'g1', studentId: '10101', requestId: 'r-1', amount: 3, note: '알바' })).toBe(false)
    expect(findJobGrant([{ id: 'g1', studentId: '10101', requestId: 'r-1', amount: 3 }], '10101')).toBeUndefined()
  })
})

describe('기타 지급', () => {
  it('기타 지급은 같은 학번에 여러 번 가능하다', async () => {
    for (let index = 0; index < 3; index += 1) {
      expect(check('10101', 'etc').ok).toBe(true)
      await grantCoinsDirect('10101', 2, `기타 ${index}`, 'etc', '선생님')
    }
    const grants = grantsOf('10101')
    expect(grants).toHaveLength(3)
    expect(grants.every((grant) => grant.kind === 'etc')).toBe(true)
  })

  it('알바를 받은 학번도 기타 지급은 받을 수 있다', async () => {
    await grantCoinsDirect('10101', 3, '', 'job', '선생님')
    expect(check('10101', 'etc').ok).toBe(true)
    await grantCoinsDirect('10101', 1, '', 'etc', '선생님')
    expect(grantsOf('10101')).toHaveLength(2)
  })
})

describe('지급한 사람과 기록장', () => {
  it('지급한 사람 이름이 없으면 막는다', () => {
    const result = check('10101', 'etc', '   ')
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.message).toMatch(/지급한 사람/)
  })

  it('지급 기록에 지급한 사람·시간·대상·금액·종류가 남는다', async () => {
    await grantCoinsDirect('10101', 3, '부스 도우미', 'job', '김쌤')
    const grant = grantsOf('10101')[0]!
    expect(grant).toMatchObject({ by: '김쌤', amount: 3, kind: 'job', note: '부스 도우미', requestId: 'direct' })
    expect(grant.at).toBeDefined()
    expect(logRows()[0]).toMatchObject({ action: 'grant', studentId: '10101', amount: 3, kind: 'job', by: '김쌤' })
    expect((logRows()[0] as { at: unknown }).at).toBeDefined()
  })

  it('취소해도 기록장에 지급과 취소가 모두 남는다', async () => {
    await grantCoinsDirect('10101', 3, '', 'job', '김쌤')
    await cancelDirectGrant(grantsOf('10101')[0]!, '이쌤')
    expect(grantsOf('10101')).toHaveLength(0)
    const rows = logRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ action: 'grant', by: '김쌤' })
    expect(rows[1]).toMatchObject({ action: 'cancel', studentId: '10101', amount: 3, kind: 'job', by: '이쌤' })
  })

  it('기록장은 한 번 쓰면 지우거나 고칠 수 없다', async () => {
    await grantCoinsDirect('10101', 3, '', 'etc', '김쌤')
    const { writeBatch, doc } = await import('firebase/firestore')
    const batch = writeBatch({} as never)
    batch.delete(doc({} as never, 'adminLog', [...h.data.keys()].find((path) => path.startsWith('adminLog/'))!.split('/')[1]!))
    await expect(batch.commit()).rejects.toMatchObject({ code: 'permission-denied' })
    expect(logRows()).toHaveLength(1)
  })
})

describe('랭킹 제외 스위치', () => {
  /** 랭킹과 같은 계산: 학번별로 지급 합계를 낸다(학생 7번 함수 대신 테스트용 합계). */
  const totals = (grants: DirectGrantLike[]) => {
    const sums = new Map<string, number>()
    for (const grant of grants) sums.set(grant.studentId, (sums.get(grant.studentId) ?? 0) + grant.amount)
    return Object.fromEntries(sums)
  }

  beforeEach(async () => {
    // 10101: 알바 5 + 기타 2 + 신청 승인 3 / 10102: 신청 승인 4 / 10103: 알바만 6
    await grantCoinsDirect('10101', 5, '', 'job', '선생님')
    await grantCoinsDirect('10101', 2, '', 'etc', '선생님')
    await grantCoinsDirect('10103', 6, '', 'job', '선생님')
    h.data.set('students/10101/grants/req1', { requestId: 'r-1', amount: 3 })
    h.data.set('students/10102/grants/req2', { requestId: 'r-2', amount: 4 })
  })

  it('끄면(기본) 알바 코인이 랭킹 점수에서 빠진다', () => {
    const ranked = totals(grantsForRanking(allGrants(), false))
    expect(ranked).toEqual({ '10101': 5, '10102': 4 })
    expect('10103' in ranked).toBe(false)
  })

  it('켜면 알바 코인도 랭킹에 들어간다', () => {
    expect(totals(grantsForRanking(allGrants(), true))).toEqual({ '10101': 10, '10102': 4, '10103': 6 })
  })

  it('랭킹에서 빼도 간식 교환용 잔액과 학생 화면의 모은 코인(원래 지급 목록)은 그대로다', () => {
    const before = allGrants()
    const snapshot = JSON.stringify(before)
    grantsForRanking(before, false)
    expect(JSON.stringify(before)).toBe(snapshot)
    expect(totals(before)).toEqual({ '10101': 10, '10102': 4, '10103': 6 })
  })
})

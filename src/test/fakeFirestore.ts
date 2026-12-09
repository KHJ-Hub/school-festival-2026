/**
 * 테스트 전용 가짜 Firestore(메모리). 실제 앱에서는 쓰지 않습니다.
 * - 트랜잭션: 읽은 문서가 커밋 전에 바뀌었으면 처음부터 다시 실행(최대 5번), 실제 Firestore와 같은 낙관적 방식
 * - 커밋할 때 firestore.rules의 재고·교환 잠금·교환권 규칙을 같은 뜻으로 검사(어기면 permission-denied, 아무것도 안 바뀜)
 */
type Data = Record<string, unknown>
type Entry = { data: Data; version: number }
type ColRef = { kind: 'col'; path: string }
type DocRef = { kind: 'doc'; path: string; id: string }
type Op = { t: 'set' | 'update' | 'delete'; path: string; data?: Data }

export const fake = {
  docs: new Map<string, Entry>(),
  user: { uid: 'student-a', admin: false },
  version: 0,
  tick: 0,
  auto: 0,
  commits: 0,
}

export function resetFake() {
  fake.docs.clear()
  fake.user = { uid: 'student-a', admin: false }
  fake.version = 0
  fake.tick = 0
  fake.auto = 0
  fake.commits = 0
}

export function readDoc(path: string): Data | undefined {
  const entry = fake.docs.get(path)
  return entry ? structuredClone(entry.data) : undefined
}

export function putDoc(path: string, data: Data) {
  fake.docs.set(path, { data: structuredClone(data), version: ++fake.version })
}

export function listDocs(prefix: string): { path: string; data: Data }[] {
  return [...fake.docs.entries()].filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/')).map(([path, entry]) => ({ path, data: structuredClone(entry.data) }))
}

const denied = () => Object.assign(new Error('permission-denied'), { code: 'permission-denied' })
const yieldTurn = () => new Promise((resolve) => setTimeout(resolve, 0))

function snapshot(path: string) {
  const entry = fake.docs.get(path)
  return { id: path.split('/').pop() ?? '', exists: () => Boolean(entry), data: () => (entry ? structuredClone(entry.data) : undefined) }
}

// ───── 규칙 흉내(firestore.rules와 같은 뜻) ─────

type State = Map<string, Data>

function checkRules(op: Op, before: State, after: State, user: { uid: string; admin: boolean }) {
  const admin = user.admin
  const uid = user.uid
  const parts = op.path.split('/')
  const old = before.get(op.path)
  const next = after.get(op.path)

  // 알바 지급: grants/job 은 이미 있으면 다시 못 씀, kind=job 은 job 문서로만
  if (parts[0] === 'students' && parts[2] === 'grants') {
    if (!admin) throw denied()
    if (op.t !== 'delete' && parts[3] === 'job' && old) throw denied()
    if (op.t !== 'delete' && parts[3] !== 'job' && next?.kind === 'job') throw denied()
    return
  }
  if (parts[0] === 'adminLog') {
    if (!admin || old || op.t === 'delete') throw denied()
    return
  }
  // 교환권
  if (parts[0] === 'students' && parts[2] === 'vouchers') {
    const [, sid, , code] = parts
    if (op.t === 'delete') { if (!admin) throw denied(); return }
    if (old) {
      // 아직 안 쓴(issued) 교환권만 운영진이 바꿀 수 있음
      if (!admin || old.status !== 'issued') throw denied()
      return
    }
    const account = before.get(`accounts/${sid}`)
    if (!account || account.uid !== uid || !next) throw denied()
    if (next.status !== 'issued' || next.uid !== uid) throw denied()
    const menus = (before.get('settings/menus')?.items ?? {}) as Record<string, { enabled: boolean; cost: number; components: Record<string, number> }>
    const menu = menus[String(next.menuId)]
    if (!menu || menu.enabled !== true || menu.cost !== next.cost || JSON.stringify(sortKeys(menu.components)) !== JSON.stringify(sortKeys(next.components as Record<string, number>))) throw denied()
    if (after.get(`students/${sid}/meta/exchange`)?.code !== code) throw denied()
    const keys = Object.keys((next.components ?? {}) as Record<string, number>)
    if (keys.length < 1 || keys.length > 4) throw denied()
    for (const itemId of keys) if (after.get(`inventory/${itemId}`)?.lastCode !== code) throw denied()
    return
  }
  // 교환 잠금
  if (parts[0] === 'students' && parts[2] === 'meta') {
    if (op.t === 'delete') { if (!admin) throw denied(); return }
    if (old) throw denied()
    const voucher = after.get(`students/${parts[1]}/vouchers/${String(next?.code)}`)
    if (parts[3] !== 'exchange' || !voucher || voucher.uid !== uid) throw denied()
    return
  }
  // 재고 품목
  if (parts[0] === 'inventory') {
    if (op.t === 'delete' || !old) { if (!admin) throw denied(); return }
    const qty = next?.qty
    if (admin) { if (typeof qty !== 'number' || qty < 0) throw denied(); return }
    const changed = Object.keys({ ...old, ...next }).filter((key) => JSON.stringify(old[key]) !== JSON.stringify(next?.[key]))
    if (changed.some((key) => !['qty', 'lastSid', 'lastCode'].includes(key))) throw denied()
    const vpath = `students/${String(next?.lastSid)}/vouchers/${String(next?.lastCode)}`
    const voucher = after.get(vpath)
    if (before.has(vpath) || !voucher || voucher.uid !== uid || voucher.status !== 'issued') throw denied()
    const count = (voucher.components as Record<string, number>)[parts[1]!] ?? NaN
    if (qty !== Number(old.qty) - count || Number(qty) < 0) throw denied()
    return
  }
  if (parts[0] === 'settings') { if (!admin) throw denied(); return }
}

function sortKeys(map: Record<string, number> | undefined) {
  return Object.keys(map ?? {}).sort().map((key) => [key, map![key]])
}

async function commit(ops: Op[], user = { ...fake.user }) {
  const before: State = new Map([...fake.docs].map(([path, entry]) => [path, entry.data]))
  const after: State = new Map(before)
  for (const op of ops) {
    if (op.t === 'delete') after.delete(op.path)
    else if (op.t === 'set') after.set(op.path, structuredClone(op.data!))
    else {
      const current = after.get(op.path)
      if (!current) throw Object.assign(new Error('not-found'), { code: 'not-found' })
      after.set(op.path, { ...current, ...structuredClone(op.data!) })
    }
  }
  for (const op of ops) checkRules(op, before, after, user)
  for (const op of ops) {
    const data = after.get(op.path)
    if (data) fake.docs.set(op.path, { data, version: ++fake.version })
    else fake.docs.delete(op.path)
  }
  fake.commits += 1
}

// ───── firebase/firestore 대신 쓰는 함수들 ─────

export const firestoreModule = {
  collection: (base: unknown, ...segs: string[]): ColRef => ({ kind: 'col', path: [(base as ColRef)?.kind === 'col' ? (base as ColRef).path : '', ...segs].filter(Boolean).join('/') }),
  doc: (base: unknown, ...segs: string[]): DocRef => {
    const path = (base as ColRef)?.kind === 'col' ? `${(base as ColRef).path}/${segs[0] ?? `auto${++fake.auto}`}` : segs.join('/')
    return { kind: 'doc', path, id: path.split('/').pop() ?? '' }
  },
  serverTimestamp: () => ++fake.tick,
  getDoc: async (ref: DocRef) => snapshot(ref.path),
  setDoc: async (ref: DocRef, data: Data) => commit([{ t: 'set', path: ref.path, data }]),
  updateDoc: async (ref: DocRef, data: Data) => commit([{ t: 'update', path: ref.path, data }]),
  deleteDoc: async (ref: DocRef) => commit([{ t: 'delete', path: ref.path }]),
  addDoc: async (ref: ColRef, data: Data) => commit([{ t: 'set', path: `${ref.path}/auto${++fake.auto}`, data }]),
  writeBatch: () => {
    const ops: Op[] = []
    return {
      set: (ref: DocRef, data: Data) => { ops.push({ t: 'set', path: ref.path, data }) },
      update: (ref: DocRef, data: Data) => { ops.push({ t: 'update', path: ref.path, data }) },
      delete: (ref: DocRef) => { ops.push({ t: 'delete', path: ref.path }) },
      commit: () => commit(ops),
    }
  },
  runTransaction: async <T>(_db: unknown, run: (tx: unknown) => Promise<T>): Promise<T> => {
    // 트랜잭션을 시작한 기기로 규칙을 검사합니다(여러 기기가 동시에 실행하는 테스트용).
    const user = { ...fake.user }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const reads = new Map<string, number>()
      const ops: Op[] = []
      const tx = {
        get: async (ref: DocRef) => {
          await yieldTurn()
          reads.set(ref.path, fake.docs.get(ref.path)?.version ?? 0)
          return snapshot(ref.path)
        },
        set: (ref: DocRef, data: Data) => { ops.push({ t: 'set', path: ref.path, data }); return tx },
        update: (ref: DocRef, data: Data) => { ops.push({ t: 'update', path: ref.path, data }); return tx },
        delete: (ref: DocRef) => { ops.push({ t: 'delete', path: ref.path }); return tx },
      }
      const result = await run(tx)
      await yieldTurn()
      const stale = [...reads].some(([path, version]) => (fake.docs.get(path)?.version ?? 0) !== version)
      if (stale) continue
      await commit(ops, user)
      return result
    }
    throw Object.assign(new Error('aborted'), { code: 'aborted' })
  },
  collectionGroup: () => ({}),
  onSnapshot: () => () => undefined,
  getDocs: async () => ({ docs: [] }),
  query: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
}

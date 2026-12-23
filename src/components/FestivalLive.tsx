import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  StudentVoucherCard,
  calculateCoinBalance,
  calculateTotalEarned,
  canAffordMenu,
  createCoinRequest,
  findDemoStudent,
  findEnabledMenu,
  isDemoStudentId,
  issueVoucher,
  markVoucherUsed,
  rankByTotalEarned,
  resolveCoinRequest,
} from '../studentTasks'
import { DEMO_GRANTS, DEMO_MENUS, DEMO_REQUESTS, DEMO_STUDENTS, DEMO_VOUCHERS } from '../tasks/fixtures'
import type { SnackMenu } from '../tasks/taskTypes'
import {
  saveNewRequest,
  cancelExchange,
  exchangeVoucher,
  saveRanking,
  saveResolution,
  saveVoucherUse,
  useAdminData,
  useInventory,
  useMenus,
  useRankingSettings,
  useRankingState,
  type StoredVoucher,
  useStudentData,
} from '../data/store'
import { creditLabel } from '../credits'
import { Barcode } from './Barcode'
import { VoucherArt, snackEmoji } from './VoucherArt'
import { SnackIcon } from './SnackIcon'
import { VoucherBig } from './VoucherBig'
import { CoinRain } from './CoinRain'
import { RankCheer } from './RankCheer'
import { QuietFail } from './QuietFail'
import type { AppMode } from './ModeSwitcher'
import type { Account } from './nicknameRules'
import './FestivalLive.css'
import { useFold } from './adminFold'
import { redeemAtBooth } from './voucherUse'
import { grantsForRanking } from './jobGrant'
import { withTiedRanks } from './rankTies'
import { readScanCode } from './scanCode'
import { withStock, componentsText } from './stockRules'

/**
 * 교사 관리 파일: 학생들이 만든 함수(src/tasks/)를 실제 화면 흐름에 연결합니다.
 * 학생 함수의 계산 결과는 그대로 쓰고, 바뀐 부분만 Firestore에 저장합니다(src/data/store.ts).
 * 학생 코드에서 오류가 나도 화면이 멈추지 않도록 호출마다 감쌉니다.
 */
const NOT_BUILT = '아직 구현되지 않은 교육용 기능입니다.'
/** 학생 1명이 받을 수 있는 교환권 수(취소된 교환권은 세지 않음). 기획서: 모은 코인으로 메뉴 하나를 고르는 방식. */
const VOUCHERS_PER_STUDENT = 1

/**
 * 이름표("N번 학생이 만든 기능 / 만드는 중")를 정하려고, 화면을 열 때 연습 데이터로 학생 함수를 한 번씩 돌려 봅니다.
 * 테스트(src/tasks/__tests__)의 대표 경우 하나만 확인하므로, 정확한 채점은 npm test로 합니다.
 * 학생 코드가 연습 데이터를 고쳐도 다른 화면에 영향이 없게 복사본을 넘깁니다.
 */
function probeBuilt(): Record<number, boolean> {
  const copy = <T,>(value: T): T => structuredClone(value)
  const bag = DEMO_MENUS[1]!
  const card = safe(() => JSON.stringify(StudentVoucherCard({ voucher: copy(DEMO_VOUCHERS[0]!), menuName: '확인' })), '')
  return {
    1: safe(() => isDemoStudentId('90001') === true && findDemoStudent(copy(DEMO_STUDENTS), '90001')?.nickname === '별빛여우', false),
    2: safe(() => createCoinRequest(copy(DEMO_REQUESTS), '90001', 3).ok === true, false),
    3: safe(() => calculateTotalEarned('90001', copy(DEMO_GRANTS)) === 5, false),
    4: safe(() => resolveCoinRequest(copy(DEMO_REQUESTS), copy(DEMO_GRANTS), 'r-3', 'approve').ok === true, false),
    5: safe(() => issueVoucher(copy(DEMO_VOUCHERS), '90001', copy(bag), 5).ok === true, false),
    6: safe(() => markVoucherUsed(copy(DEMO_VOUCHERS), 'v-1').ok === true, false),
    7: safe(() => rankByTotalEarned(copy(DEMO_GRANTS), 5).length > 0, false),
    8: card !== '' && !card.includes('TODO'),
  }
}
const BUILT = probeBuilt()
const SAVE_FAILED = '저장하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'
/** 배정상회 안내 문구(화면 문구만 모아 둔 곳) */
const SHOP_TEXT = {
  welcome: '어서 오세요, 단골 등록 완료! 학번을 한 번 더 확인하고, 아래에서 코인을 적립해요.',
  requested: '적립 신청 완료! 사장님이 확인 후 코인을 쏴드릴게요 💸',
  noCoins: '코인이 부족합니다.',
  soldOut: '아이고, 다 팔렸어요! 다른 물건을 골라 주세요.',
  showBarcode: '계산대에서 이 바코드를 보여 주세요.',
  used: '이미 사용되었습니다',
  cancelled: '취소된 교환권입니다',
  unknown: '사용할 수 없는 교환권입니다',
}
/** 랭킹 1·2·3등 칭호 */
const HONORS: Record<number, { icon: string; title: string }> = {
  1: { icon: '👑', title: '왕단골' },
  2: { icon: '🥈', title: '큰손 단골' },
  3: { icon: '🥉', title: '단골손님' },
}

function safe<T>(run: () => T, fallback: T): T {
  try {
    return run()
  } catch {
    return fallback
  }
}

/** 운영진 화면용: 중복 수령 확인을 위해 닉네임과 학번·이름을 함께 보여 줍니다. */
function adminLabel(studentId: string, accounts: Account[]): string {
  const account = accounts.find((item) => item.studentId === studentId)
  return account ? `${account.nickname} (${account.studentId} ${account.name})` : `${studentId} (미등록)`
}

/** 스캔(사용 처리) 시각: "10월 31일 14:05". 예전 교환권처럼 시각이 없으면 "시각 기록 없음". */
function scanTime(voucher: StoredVoucher): string {
  const date = voucher.usedAt?.toDate()
  if (!date) return '시각 기록 없음'
  return new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
}

/** 교환권에 저장된 메뉴 이름을 먼저 쓰고(메뉴를 지워도 남음), 없으면 지금 메뉴 목록에서 찾습니다. */
function voucherMenuName(voucher: StoredVoucher, menus: SnackMenu[]): string {
  return voucher.menuName ?? menus.find((menu) => menu.id === voucher.menuId)?.name ?? DEMO_MENUS.find((menu) => menu.id === voucher.menuId)?.name ?? '메뉴'
}

/** open과 onToggle을 함께 주면 제목 줄에 접기/펼치기 버튼이 생기고, 접힌 동안에는 folded 문구만 보입니다. */
function Section({ no, title, desc, built = true, open, onToggle, folded, children }: { no: number; title: string; desc: string; built?: boolean; open?: boolean; onToggle?: (open: boolean) => void; folded?: string; children: ReactNode }) {
  const closed = onToggle !== undefined && open === false
  return (
    <article className="panel live-section">
      <div className="live-head">
        <div className="live-title-row">
          <h2>{title}</h2>
          <span className={`live-badge ${built ? 'done' : 'todo'}`}>{creditLabel(no, built)}</span>
        </div>
        {closed ? (folded ? <p>{folded}</p> : null) : <p>{desc}</p>}
        {onToggle && <button type="button" className="live-toggle" onClick={() => onToggle(closed)} aria-expanded={!closed}>{closed ? '펼치기' : '접기'}</button>}
      </div>
      {!closed && children}
    </article>
  )
}

/**
 * 학번·이름 등록칸. 처음이면 등록, 이미 등록한 학번이면 다시 들어오기로 처리합니다(App이 판단).
 * 랭킹 닉네임은 자동으로 지어지고(예: 배고픈고래), 학생은 "다른 이름 뽑기"로만 바꿀 수 있습니다.
 */
export function StudentIdBox({ me, busy, onEnter, onReroll, onLeave, prefill }: {
  me: Account | null
  busy: boolean
  onEnter: (input: { studentId: string; name: string }) => Promise<string | null>
  onReroll: () => Promise<string | null>
  onLeave: () => void
  /** 선생님 체험 QR로 들어오면 학번·이름을 미리 채웁니다. */
  prefill?: { studentId: string; name: string } | null
}) {
  const [studentId, setStudentId] = useState(prefill?.studentId ?? '')
  const [name, setName] = useState(prefill?.name ?? '')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  // 1번 학생 함수가 만들어졌는지: 올바른 연습 학번을 넣어 보고 확인합니다.
  const built = BUILT[1]!

  const submit = async () => {
    setWorking(true)
    const problem = await onEnter({ studentId, name })
    setWorking(false)
    setError(problem ?? '')
    if (!problem) {
      setStudentId('')
      setName('')
    }
  }

  const reroll = async () => {
    setWorking(true)
    const problem = await onReroll()
    setWorking(false)
    setError(problem ?? '')
    if (!problem) setDone('순위 이름을 새로 뽑았어요.')
  }

  if (me) {
    return (
      <section className="panel live-id registered">
        <div className="live-registered">
          <span className="live-check" aria-hidden="true">✓</span>
          <div>
            <small>순위에는 이 이름으로 나와요</small>
            <strong>{me.nickname}</strong>
            <small>{done || SHOP_TEXT.welcome}</small>
          </div>
        </div>
        <div className="live-buttons">
          <button className="live-reset" onClick={() => void reroll()} disabled={working}>{working ? '뽑는 중…' : '다른 이름 뽑기'}</button>
          <button className="live-reset" onClick={() => { setError(''); setDone(''); onLeave() }}>나가기</button>
        </div>
        {error && <p className="live-error" role="alert">{error}</p>}
      </section>
    )
  }

  return (
    <section className="panel live-id">
      <div className="live-head">
        <div className="live-title-row">
          <h2>단골 등록</h2>
          <span className={`live-badge ${built ? 'done' : 'todo'}`}>{creditLabel(1, built)}</span>
        </div>
      </div>
      {prefill && studentId === prefill.studentId && <p className="live-message try-hello" role="status">선생님 체험용 학번이에요. 아래 [단골 등록 / 다시 오기]만 눌러 주세요.</p>}
      <div className="live-id-fields">
        <label>
          학번 (숫자 5자리)
          <input value={studentId} onChange={(event) => setStudentId(event.target.value)} inputMode="numeric" maxLength={5} />
        </label>
        <label>
          이름 (명단 확인용 · 화면에는 안 나와요)
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={20} />
        </label>
      </div>
      <div className="live-id-action">
        <button className="primary-button" onClick={() => void submit()} disabled={busy || working}>{busy ? '연결 중…' : working ? '확인 중…' : '단골 등록 / 다시 오기'} <span>→</span></button>
      </div>
      <p className="live-empty">순위 이름은 자동으로 지어져요(예: 배고픈고래). 이미 단골이라면 같은 학번·이름으로 다시 들어와요.</p>
      {error && <p className="live-error" role="alert">{error}</p>}
    </section>
  )
}

export function FestivalLive({ mode, me, isAdmin }: { mode: AppMode; me: Account | null; isAdmin: boolean }) {
  const studentId = me?.studentId ?? ''
  const mine = useStudentData(studentId || null)
  const all = useAdminData(isAdmin)
  const { menus: menuList } = useMenus()
  const [amount, setAmount] = useState(3)
  const [requestOpen, setRequestOpen] = useState(true)
  const [exchangeOpen, setExchangeOpen] = useState(true)
  // 운영진 카드: 자주 쓰는 승인·스캔은 폰에서도 펼쳐 두고, 접으면 이 기기에 기억합니다.
  const [approveOpen, setApproveOpen] = useFold('approve', true)
  const [scanOpen, setScanOpen] = useFold('scan', true)
  // 적립 신청은 한 번만: 신청 중이거나 이미 승인된 건이 있으면 새 신청을 막습니다(거절된 건만 있으면 다시 신청 가능).
  const requestApproved = mine.requests.some((request) => request.status === 'approved')
  const requestPending = mine.requests.some((request) => request.status === 'pending')
  const requestLocked = requestApproved || requestPending
  // 승인되면 신청 카드를 자동으로 접어 줍니다.
  useEffect(() => {
    if (requestApproved) setRequestOpen(false)
  }, [requestApproved])
  const [message, setMessage] = useState('')
  const [scanCode, setScanCode] = useState('')
  const [scanned, setScanned] = useState<{ studentId: string; voucherId: string; held: boolean; outcome?: { ok: boolean; message: string } } | null>(null)
  // 교환권 크게 보기. 폰의 뒤로 가기를 눌러도 사이트를 나가지 않고 큰 화면만 닫히게 방문 기록을 한 칸 만듭니다.
  const [big, setBig] = useState<{ id: string; printing: boolean } | null>(null)
  const openBig = (id: string, printing = false) => {
    window.history.pushState({ voucherBig: true }, '')
    setBig({ id, printing })
  }
  const closeBig = useCallback(() => {
    setBig(null)
    if (window.history.state?.voucherBig) window.history.back()
  }, [])
  useEffect(() => {
    const onBack = () => setBig(null)
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])
  const bigVoucher = big ? mine.vouchers.find((voucher) => voucher.id === big.id) : undefined
  const [lastNotBuilt, setLastNotBuilt] = useState<Record<number, boolean>>({})

  const balance = safe(() => calculateCoinBalance(studentId, mine.grants, mine.vouchers), 0)
  // 취소되지 않은 교환권이 이미 한 장 있으면 더 바꿀 수 없습니다.
  const exchangedAll = mine.vouchers.filter((voucher) => voucher.status !== 'cancelled').length >= VOUCHERS_PER_STUDENT
  // 재고는 아직 고를 수 있는 학생과 운영진만 실시간으로 봅니다(교환할 때마다 모든 폰이 다시 읽으면 하루 무료 읽기 한도를 금방 씁니다).
  const { items: stockItems } = useInventory(isAdmin || (studentId !== '' && !exchangedAll))
  // 구성품 재고가 모자란 메뉴는 enabled를 false로 바꿔서, 1번 학생 함수와 화면이 그대로 "품절"로 다룹니다. 교환을 마친 학생에게는 품절 표시가 필요 없습니다.
  const menus = exchangedAll ? menuList : withStock(menuList, stockItems)
  // 교환을 마치면 간식 교환 카드를 자동으로 접어 줍니다.
  useEffect(() => {
    if (exchangedAll) setExchangeOpen(false)
  }, [exchangedAll])
  const earned = safe(() => calculateTotalEarned(studentId, mine.grants), 0)
  const pending = all.requests.filter((request) => request.status === 'pending')
  const issued = all.vouchers.filter((voucher) => voucher.status === 'issued')
  // 최근에 사용 처리한 순서(시간 기록이 없는 예전 교환권은 맨 뒤)
  const used = all.vouchers
    .filter((voucher) => voucher.status === 'used')
    .sort((a, b) => (b.usedAt?.toMillis() ?? 0) - (a.usedAt?.toMillis() ?? 0))

  const report = (no: number, text: string, notBuilt: boolean) => {
    setMessage(text)
    setLastNotBuilt((current) => ({ ...current, [no]: notBuilt }))
  }

  const submitRequest = async () => {
    if (requestLocked) return report(2, requestApproved ? '코인 적립 신청은 한 번만 할 수 있어요.' : SHOP_TEXT.requested, false)
    const result = safe(() => createCoinRequest(mine.requests, studentId, amount), { ok: false, message: '오류가 났어요. 코드를 확인해 보세요.', requests: mine.requests })
    const created = result.ok ? result.requests.find((request) => !mine.requests.some((old) => old.id === request.id)) : undefined
    if (created) {
      try {
        await saveNewRequest(studentId, created)
      } catch {
        return report(2, SAVE_FAILED, false)
      }
    }
    if (created) setRequestOpen(false)
    // 성공하면 배정상회 문구로, 실패하면 학생 함수가 정한 문구를 그대로 보여 줍니다.
    report(2, result.ok ? SHOP_TEXT.requested : result.message, result.message === NOT_BUILT)
  }

  // 교환 버튼을 여러 번 눌러도 요청은 한 번만 보냅니다(처리 중에는 버튼도 잠김).
  const exchanging = useRef(false)
  const [exchangeBusy, setExchangeBusy] = useState(false)
  const exchange = async (menuId: string) => {
    if (exchanging.current) return
    exchanging.current = true
    setExchangeBusy(true)
    try {
      await exchangeOnce(menuId)
    } finally {
      exchanging.current = false
      setExchangeBusy(false)
    }
  }
  const exchangeOnce = async (menuId: string) => {
    if (exchangedAll) return report(5, '교환권은 한 사람당 한 번만 받을 수 있어요.', false)
    const menu = safe(() => findEnabledMenu(menus, menuId), undefined)
    if (!menu) return report(1, SHOP_TEXT.soldOut, false)
    if (!safe(() => canAffordMenu(balance, menu), false)) return report(1, SHOP_TEXT.noCoins, false)
    const result = safe(() => issueVoucher(mine.vouchers, studentId, menu, balance), { ok: false, message: '오류가 났어요. 코드를 확인해 보세요.', vouchers: mine.vouchers })
    const created = result.ok ? result.vouchers.find((voucher) => !mine.vouchers.some((old) => old.id === voucher.id)) : undefined
    if (created) {
      report(5, '교환권을 만드는 중이에요… 잠깐만 기다려 주세요.', false)
      // 저장은 트랜잭션 한 번: 교환 잠금(학번당 1번) 확인, 구성품 재고 차감, 교환권 만들기를 함께 합니다.
      const saved = await exchangeVoucher(studentId, menuList.find((item) => item.id === menu.id) ?? { ...menu, components: {} })
      if (!saved.ok) {
        if (saved.reason === 'already') return report(5, '교환권은 한 사람당 한 번만 받을 수 있어요.', false)
        if (saved.reason === 'soldout') return report(1, SHOP_TEXT.soldOut, false)
        return report(5, '사람이 몰려서 교환하지 못했어요. 잠시 뒤 다시 눌러 주세요.', false)
      }
      openBig(saved.code, true)
    }
    report(5, result.ok ? `${menu.name} 교환권이 나왔어요! 아래 교환권을 계산대에서 보여 주세요.` : result.message, result.message === NOT_BUILT)
  }

  const decide = async (requestId: string, decision: 'approve' | 'reject') => {
    const before = { requests: all.requests, grants: all.grants }
    const result = safe(() => resolveCoinRequest(all.requests, all.grants, requestId, decision), { ok: false, message: '오류가 났어요. 코드를 확인해 보세요.', requests: all.requests, grants: all.grants })
    if (result.ok) {
      try {
        await saveResolution(before, { requests: result.requests, grants: result.grants })
      } catch {
        return report(4, SAVE_FAILED, false)
      }
    }
    report(4, result.message || (result.ok ? (decision === 'approve' ? '승인했어요.' : '거절했어요.') : ''), result.message === NOT_BUILT)
  }

  /** 스캔할 때 운영진이 눈으로 확인할 학생 요약: 모은 코인, 쓴 코인(교환권 가격 합), 받은 교환권 수. */
  const studentSummary = (studentId: string) => {
    const earnedTotal = all.grants.filter((grant) => grant.studentId === studentId).reduce((sum, grant) => sum + grant.amount, 0)
    const own = all.vouchers.filter((voucher) => voucher.studentId === studentId && voucher.status !== 'cancelled')
    const spent = own.reduce((sum, voucher) => sum + voucher.cost, 0)
    const problem = spent > earnedTotal ? '쓴 코인이 모은 코인보다 많아요' : own.length > VOUCHERS_PER_STUDENT ? `교환권이 ${VOUCHERS_PER_STUDENT}장보다 많아요` : ''
    return { earned: earnedTotal, spent, count: own.length, problem }
  }

  /** 바코드 스캐너가 읽은 값(또는 직접 입력한 코드)으로 교환권을 찾아 자동으로 사용 처리합니다. */
  const scanVoucher = async (code: string) => {
    const voucherId = readScanCode(code)
    setScanCode('')
    const found = all.vouchers.find((voucher) => voucher.id === voucherId)
    if (!found) {
      setScanned(null)
      return report(6, SHOP_TEXT.unknown, false)
    }
    // 쓴 코인이 모은 코인보다 많거나 교환권이 너무 많으면 자동으로 쓰지 않고 멈춥니다(코인 없이 만든 교환권 막기).
    const problem = found.status === 'issued' ? studentSummary(found.studentId).problem : ''
    setScanned({ studentId: found.studentId, voucherId, held: Boolean(problem) })
    if (problem) return report(6, `사용 처리하지 않았어요. ${problem}. 확인한 뒤 괜찮으면 [그래도 사용 처리]를 눌러 주세요.`, false)
    await redeemVoucher(voucherId)
  }

  /** 교환권 사용 처리. 스캔했을 때, 또는 운영진이 [그래도 사용 처리]를 눌렀을 때. 축제 화면은 교사가 만든 함수(voucherUse.ts)를 씁니다. */
  const redeemVoucher = async (voucherId: string) => {
    setScanned((current) => (current ? { ...current, held: false } : current))
    const result = redeemAtBooth(all.vouchers, voucherId)
    // 서버에 저장된 다음에만 "✔ 사용 처리"를 보여 줍니다(두 계산대가 같은 교환권을 찍거나 인터넷이 끊겼을 때 상품을 두 번 주지 않게).
    const show = (ok: boolean, text: string) => setScanned((current) => (current?.voucherId === voucherId ? { ...current, outcome: { ok, message: text } } : current))
    if (result.ok) {
      try {
        await saveVoucherUse(all.vouchers, result.vouchers)
      } catch {
        show(false, '저장 안 됨 · 다시 스캔해 주세요')
        return report(6, SAVE_FAILED, false)
      }
    }
    show(result.ok, result.message)
    report(6, result.message, false)
  }

  /** 운영진 교환 취소: 재고를 되돌리고 교환 잠금을 풀어요. 코인은 잔액 계산에서 취소된 교환권을 빼므로 저절로 돌아가요. */
  const cancelVoucher = async (voucher: StoredVoucher) => {
    if (!window.confirm(`${adminLabel(voucher.studentId, all.accounts)}의 "${voucherMenuName(voucher, menus)}" 교환을 취소할까요?

구성품 재고와 코인이 돌아가고, 학생은 다시 교환할 수 있어요.`)) return
    const result = await cancelExchange(voucher.studentId, voucher.id)
    if (result.ok) return report(6, '교환을 취소했어요. 재고와 코인이 돌아갔어요.', false)
    report(6, result.reason === 'used' ? '이미 사용된 교환권은 취소할 수 없어요.' : result.reason === 'cancelled' ? SHOP_TEXT.cancelled : result.reason === 'missing' ? SHOP_TEXT.unknown : SAVE_FAILED, false)
  }

  return (
    <div className="live">
      {message && <div className={`live-message ${Object.values(lastNotBuilt).some(Boolean) ? 'todo' : ''}`} role="status">{message}</div>}

      {mode === 'student' && !studentId && !isAdmin && (
        <div className="live-message" role="status">위에서 학번·이름으로 단골 등록을 하면 코인을 적립할 수 있어요.</div>
      )}

      {mode === 'student' && studentId && (
        <>
          <QuietFail><CoinRain key={studentId} total={earned} loaded={mine.grantsLoaded} /></QuietFail>
          {big && bigVoucher && <QuietFail key={big.id}><VoucherBig voucher={bigVoucher} menuName={voucherMenuName(bigVoucher, menus)} printing={big.printing} onClose={closeBig} /></QuietFail>}
          <Section no={2} title="코인 적립 신청" desc="받은 실물 코인 수를 적어 신청하면, 사장님이 코인을 받고 확인해 드려요." built={BUILT[2]} open={requestOpen} onToggle={setRequestOpen} folded={`신청 ${mine.requests.length}건 · 기다리는 중 ${mine.requests.filter((request) => request.status === 'pending').length}건`}>
            {requestLocked ? (
              <p className="live-message">{requestApproved ? '코인 적립 완료! 적립 신청은 한 번만 할 수 있어요.' : SHOP_TEXT.requested}</p>
            ) : (
              <div className="live-row">
                <input type="number" min={1} value={amount} onChange={(event) => setAmount(Number(event.target.value))} aria-label="신청할 코인 수" />
                <button className="primary-button" onClick={() => void submitRequest()}>코인 적립 신청 <span>→</span></button>
              </div>
            )}
            <ul className="live-list one-line">
              {mine.requests.map((request) => (
                <li key={request.id}><span>{request.claimedAmount} coin 신청</span><b className={`live-status ${request.status}`}>{{ pending: '기다리는 중', approved: `승인됨${request.approvedAmount !== undefined && request.approvedAmount !== request.claimedAmount ? ` (${request.approvedAmount} coin)` : ''}`, rejected: '거절됨' }[request.status]}</b></li>
              ))}
            </ul>
          </Section>

          <Section no={3} title="내 코인" desc={exchangedAll ? '교환을 마쳤어요. 모은 코인은 순위 점수로 남아요.' : '교환에 쓸 수 있는 코인과 지금까지 모은 코인이에요.'} built={BUILT[3]}>
            <div className="live-numbers coin-coupons">
              {/* 교환은 한 번뿐이라, 교환한 뒤에는 남은 코인 대신 "교환 완료"를 보여 줍니다. */}
              {exchangedAll
                ? <div className="done coupon"><strong>교환 완료 ✓</strong><small>간식 교환</small></div>
                : <div className="coupon"><strong>{balance}<span> coin</span></strong><small>교환에 쓸 수 있는 코인</small></div>}
              <div className="coupon"><strong>{earned}<span> coin</span></strong><small>지금까지 모은 코인</small></div>
            </div>
          </Section>

          <Section no={5} title="간식 진열대" desc="모은 코인으로 원하는 간식 하나를 골라요. 교환은 한 번만 할 수 있어요." built={BUILT[5]} open={exchangeOpen} onToggle={setExchangeOpen} folded={exchangedAll ? `교환 완료 ✓ · ${mine.vouchers.filter((voucher) => voucher.status !== 'cancelled').map((voucher) => voucherMenuName(voucher, menus)).join(', ')}` : '아직 교환하지 않았어요.'}>
            {exchangedAll && <p className="live-message">교환을 마쳤어요. 아래 교환권을 계산대에서 보여 주세요.</p>}
            <ul className="shelf">
              {menus.map((menu) => (
                <li key={menu.id} className={`shelf-item ${menu.enabled ? '' : 'sold-out'}`}>
                  <span className="shelf-emoji" aria-hidden="true"><SnackIcon menuName={menu.name} fallback={snackEmoji(menu.name)} /></span>
                  <span className="shelf-name">{menu.name}{!exchangedAll && stockItems.length > 0 && <small>{componentsText(menuList.find((item) => item.id === menu.id)?.components ?? {}, stockItems)}</small>}</span>
                  <span className="price-tag" aria-label={`가격 ${menu.cost}코인`}>{menu.cost}<small>코인</small></span>
                  {!menu.enabled && <span className="soldout-stamp" aria-hidden="true">품절</span>}
                  {!menu.enabled ? <button disabled>품절</button> : exchangedAll ? <button disabled>교환 완료</button> : <button onClick={() => void exchange(menu.id)} disabled={exchangeBusy}>{exchangeBusy ? '교환 중…' : '교환하기'}</button>}
                </li>
              ))}
              {menus.length === 0 && <li className="shelf-empty">아직 진열된 간식이 없어요.</li>}
            </ul>
          </Section>

          <Section no={8} title="내 교환권" desc="계산대에서 바코드를 보여 주면 사장님이 찍어 드려요." built={BUILT[8]}>
            {mine.vouchers.length === 0 ? <p className="live-empty">아직 받은 교환권이 없어요.</p> : (
              <div className="live-cards">
                {mine.vouchers.map((voucher) => (
                  <div key={voucher.id} className={`gifticon ${voucher.status}`}>
                    <VoucherArt menuName={voucherMenuName(voucher, menus)} status={voucher.status} />
                    <StudentVoucherCard voucher={voucher} menuName={voucherMenuName(voucher, menus)} />
                    <div className="gifticon-code" onClick={voucher.status === 'issued' ? () => openBig(voucher.id) : undefined}>
                      <Barcode value={voucher.id} />
                      <small>{voucher.id}</small>
                      <span>{voucher.status === 'issued' ? SHOP_TEXT.showBarcode : voucher.status === 'used' ? SHOP_TEXT.used : SHOP_TEXT.cancelled}</span>
                      {voucher.status === 'issued' && <button type="button" className="gifticon-zoom">바코드 크게 보기</button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </>
      )}

      {mode === 'admin' && isAdmin && (
        <>
          <Section no={4} title="적립 신청 승인" desc="손님이 낸 실물 코인을 받은 뒤 승인해요. 누가 신청했는지 이름·학번이 함께 보여요." built={BUILT[4]} open={approveOpen} onToggle={setApproveOpen} folded={`기다리는 신청 ${pending.length}건`}>
            {pending.length === 0 ? <p className="live-empty">기다리는 신청이 없어요.</p> : (
              <ul className="live-list">
                {pending.map((request) => (
                  <li key={request.id}>
                    <span>{adminLabel(request.studentId, all.accounts)} · {request.claimedAmount} coin 신청</span>
                    <span className="live-buttons"><button onClick={() => void decide(request.id, 'approve')}>승인</button><button className="ghost" onClick={() => void decide(request.id, 'reject')}>거절</button></span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section no={6} title="계산대 · 교환권 스캔" desc="손님 폰의 바코드를 스캔하면 자동으로 처리돼요. 스캐너가 없으면 코드를 직접 입력해도 돼요." open={scanOpen} onToggle={setScanOpen} folded={`아직 안 쓴 교환권 ${issued.length}장`}>
            <form className="live-row" onSubmit={(event) => { event.preventDefault(); if (scanCode.trim()) void scanVoucher(scanCode) }}>
              <input value={scanCode} onChange={(event) => setScanCode(event.target.value)} placeholder="여기에 스캔 (예: K7F2Q9AB)" aria-label="교환권 바코드 값" autoComplete="off" />
              <button className="primary-button" type="submit">스캔 <span>→</span></button>
            </form>
            <p className="live-empty">바코드 스캐너는 읽은 값을 이 칸에 입력하고 Enter를 눌러 줘요.</p>
            {scanned && (() => {
              const info = studentSummary(scanned.studentId)
              const scannedVoucher = all.vouchers.find((voucher) => voucher.id === scanned.voucherId)
              const parts = scannedVoucher ? scannedVoucher.components ?? menuList.find((menu) => menu.id === scannedVoucher.menuId)?.components ?? {} : {}
              return (
                <>
                  {scannedVoucher && (
                    <div className={`scan-menu ${scanned.outcome && !scanned.outcome.ok ? 'bad' : scanned.held ? 'hold' : 'ok'}`}>
                      <span className="scan-menu-status">{scanned.held ? '아직 사용 처리 안 함' : scanned.outcome ? (scanned.outcome.ok ? '✔ 사용 처리했어요' : `✖ ${scanned.outcome.message}`) : '확인 중…'}</span>
                      <strong className="scan-menu-name">{voucherMenuName(scannedVoucher, menus)}</strong>
                      <span className="scan-menu-parts">{Object.keys(parts).length > 0 ? componentsText(parts, stockItems).split(' + ').map((part) => <span key={part}>{part}</span>) : '구성품 정보 없음'}</span>
                    </div>
                  )}
                <div className={`scan-student ${info.problem ? 'warn' : ''}`}>
                  <strong>{adminLabel(scanned.studentId, all.accounts)}</strong>
                  <span>모은 코인 {info.earned} · 쓴 코인 {info.spent} · 받은 교환권 {info.count}장</span>
                  {info.problem && <b>⚠ 확인 필요: {info.problem}</b>}
                  {scanned.held && (
                    <span className="scan-hold">
                      <b>아직 사용 처리 안 함 · 간식을 주기 전에 확인하세요</b>
                      <button className="ghost" onClick={() => void redeemVoucher(scanned.voucherId)}>그래도 사용 처리</button>
                    </span>
                  )}
                </div>
                </>
              )
            })()}
            {/* 사용 처리는 바코드 스캔이나 코드 입력으로만 합니다(목록에서 눌러서 쓰는 버튼 없음). */}
            <details className="live-fold">
              <summary>아직 안 쓴 교환권 {issued.length}장</summary>
              {issued.length === 0 ? <p className="live-empty">모두 사용했어요.</p> : (
                <ul className="live-list">
                  {issued.map((voucher) => (
                    <li key={voucher.id}>
                      <span>{adminLabel(voucher.studentId, all.accounts)} · {voucherMenuName(voucher, menus)} · <code>{voucher.id}</code></span>
                      <button className="ghost" onClick={() => void cancelVoucher(voucher)}>교환 취소</button>
                    </li>
                  ))}
                </ul>
              )}
            </details>
            <details className="live-fold">
              <summary>최근 스캔 기록 (사용 완료 {used.length}장)</summary>
              {used.length === 0 ? <p className="live-empty">아직 사용한 교환권이 없어요.</p> : (
                <ul className="live-list scan-log">
                  {used.slice(0, 30).map((voucher) => (
                    <li key={voucher.id}>
                      <b>{scanTime(voucher)}</b>
                      <span>{adminLabel(voucher.studentId, all.accounts)} · {voucherMenuName(voucher, menus)} · <code>{voucher.id}</code></span>
                    </li>
                  ))}
                </ul>
              )}
              {used.length > 30 && <p className="live-empty">최근 30장만 보여 줘요.</p>}
            </details>
          </Section>
        </>
      )}

    </div>
  )
}

/**
 * 랭킹 전용 화면(교실 TV·모니터용). 운영진 화면이 계산해 저장한 랭킹(닉네임·코인만)을 실시간으로 보여 줍니다.
 * 주소 끝에 #ranking 을 붙이면 바로 이 화면으로 열립니다.
 */
export function RankingBoard() {
  const { rows: ranking, loaded } = useRankingState()
  const built = BUILT[7]!
  const [first, second, third, ...rest] = ranking
  // 가운데가 1위가 되도록 [2위, 1위, 3위] 자리를 고정하고, 비어 있는 자리는 빈칸으로 둡니다.
  const podium = [second, first, third]

  return (
    <section className="board">
      <div className="board-head">
        <div>
          <h2>코인 순위 상위 열 명</h2>
          <p><span className="board-line">지금까지 모은 코인 순위예요.</span> <span className="board-line">코인을 모아 시크릿 박스에 도전!</span></p>
        </div>
        <div className="board-tags">
          <span className="board-live"><i aria-hidden="true" /> 실시간</span>
          <QuietFail><RankCheer rows={ranking} loaded={loaded} /></QuietFail>
          <span className={`live-badge ${built ? 'done' : 'todo'}`}>{creditLabel(7, built)}</span>
        </div>
      </div>

      {ranking.length === 0 ? (
        <p className="board-empty">{built ? '아직 승인된 코인이 없어요. 첫 번째 주인공이 되어 보세요!' : '7번 학생 코드가 순위를 만들면 여기에 나타나요.'}</p>
      ) : (
        <>
          <ol className="board-podium">
            {podium.map((row, index) => row ? (
              <li key={`${row.rank}-${row.nickname}`} className={`rank-${row.rank}`}>
                <span className="board-medal" aria-hidden="true">{HONORS[row.rank]?.icon}</span>
                <span className="board-honor">{HONORS[row.rank]?.title}</span>
                <b>{row.rank}위</b>
                <strong>{row.nickname}</strong>
                <em>{row.total}<small> coin</small></em>
              </li>
            ) : <li key={`empty-${index}`} className="empty" aria-hidden="true" />)}
          </ol>
          {rest.length > 0 && (
            <ol className="board-list">
              {rest.map((row) => <li key={`${row.rank}-${row.nickname}`}><b>{row.rank}위</b><span>{row.nickname}</span><strong>{row.total}<small> coin</small></strong></li>)}
            </ol>
          )}
        </>
      )}
    </section>
  )
}

/**
 * 운영진으로 로그인한 기기가 있으면(어느 화면이든) 지급 내역이 바뀔 때마다
 * 7번 학생 함수로 랭킹을 다시 계산해 닉네임·코인만 공개 랭킹에 저장합니다. 화면에는 아무것도 그리지 않습니다.
 */
export function AdminRankingSync() {
  const all = useAdminData(true)
  const { rows: ranking, loaded } = useRankingState()
  const { includeJob, loaded: settingsLoaded } = useRankingSettings(true)
  useEffect(() => {
    // 덮어쓰기 사고 막기: ① 지급 내역·계정·랭킹·랭킹 설정을 서버에서 다 읽기 전, ② 7번 학생 함수가 아직 없는 화면(예: 학생 코드가 안 합쳐진 시험 화면)에서는 저장하지 않습니다.
    if (!all.grantsLoaded || !all.accountsLoaded || !loaded || !settingsLoaded) return
    if (!safe(() => rankByTotalEarned(DEMO_GRANTS, 5).length > 0, false)) return
    // 9로 시작하는 학번(연습·선생님 체험용)은 랭킹에 넣지 않습니다(학생 상품 순위가 밀리지 않게).
    // 알바 보상 코인은 운영진 스위치(기본: 뺌)에 따라 랭킹에서만 뺍니다. 간식 교환용 잔액과 학생 화면의 "모은 코인"은 그대로입니다.
    const studentGrants = grantsForRanking(all.grants.filter((grant) => !grant.studentId.startsWith('9')), includeJob)
    // 동점이면 같은 순위(1위, 1위, 3위)로 다시 매겨서 저장합니다.
    const rows = withTiedRanks(safe(() => rankByTotalEarned(studentGrants, 10), [])).map((row) => ({
      rank: row.rank,
      nickname: all.accounts.find((account) => account.studentId === row.studentId)?.nickname ?? '닉네임 없음',
      total: row.total,
    }))
    if (JSON.stringify(rows) !== JSON.stringify(ranking)) void saveRanking(rows).catch(() => undefined)
  }, [all.grants, all.accounts, all.grantsLoaded, all.accountsLoaded, ranking, loaded, includeJob, settingsLoaded])
  return null
}

import { useEffect, useState } from 'react'
import { onAuthStateChanged, signInAnonymously, signOut, type User } from 'firebase/auth'
import { AdminLock, AdminPasswordChange } from './components/AdminLock'
import { AdminGrant } from './components/AdminGrant'
import { AdminInventory, AdminMenus } from './components/AdminMenus'
import { AdminRoster } from './components/AdminRoster'
import { AdminPrints } from './components/AdminPrints'
import { AdminNotice, NoticeBanner } from './components/ShopNotice'
import { readTryHash } from './components/teacherTry'
import { AdminRankingSync, FestivalLive, RankingBoard, StudentIdBox } from './components/FestivalLive'
import { ModeSwitcher, type AppMode } from './components/ModeSwitcher'
import { TaskPlayground } from './components/TaskPlayground'
import { type Account } from './components/nicknameRules'
import { pickFreeNickname } from './components/autoNickname'
import { VisitorSteps } from './components/PopupIntro'
import { enterStudent, isNicknameTaken, loadOwnAccount, removeStudentRecords, renameStudent, resetAllStudents, resetStudent, saveRoster, useAdminData } from './data/store'
import { ADMIN_EMAIL, auth } from './firebase'
// 배정상회 레트로 테마: 다른 스타일을 덮어쓰도록 맨 마지막에 불러옵니다(디자인만 담당).
import './retro.css'
import './effects.css'

/** 이 기기에서 마지막으로 들어온 학번(새로고침해도 다시 들어오기). 학번만 저장하고 이름은 저장하지 않습니다. */
const ME_KEY = 'festival-me'

function readMe(): string | null {
  try {
    return localStorage.getItem(ME_KEY)
  } catch {
    return null
  }
}

function writeMe(studentId: string | null) {
  try {
    if (studentId) localStorage.setItem(ME_KEY, studentId)
    else localStorage.removeItem(ME_KEY)
  } catch {
    // 시크릿 창 등 저장이 안 되는 브라우저는 새로고침하면 다시 들어오면 됩니다.
  }
}

function App() {
  // 주소 끝 #ranking / #admin 으로 화면을 바로 열 수 있습니다(교실 TV에는 #ranking).
  const [mode, setModeState] = useState<AppMode>(() => (window.location.hash === '#ranking' ? 'ranking' : window.location.hash === '#admin' ? 'admin' : 'student'))
  const setMode = (next: AppMode) => {
    setModeState(next)
    window.history.replaceState(null, '', next === 'student' ? window.location.pathname + window.location.search : `#${next}`)
  }
  // 주소 끝 #lab: 학생이 만든 함수의 원래 결과(꾸미기 전)를 보는 화면
  const [lab, setLab] = useState(() => window.location.hash === '#lab')
  useEffect(() => {
    const onHash = () => setLab(window.location.hash === '#lab')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  // 주소 끝 #try=99001: 선생님 체험 QR. 학생 화면에 학번·이름을 미리 채웁니다.
  const [tryPrefill] = useState(() => readTryHash(window.location.hash))
  const [user, setUser] = useState<User | null>(null)
  const [me, setMe] = useState<Account | null>(null)
  const isAdmin = user?.email === ADMIN_EMAIL
  const admin = useAdminData(isAdmin)

  // 학생은 화면에 안 보이는 익명 로그인으로 기기마다 구분합니다. 운영진이 잠그면 다시 익명으로 돌아갑니다.
  // 접속이 막히면(인터넷 불안, 같은 와이파이에서 한꺼번에 접속) 안내를 띄우고 10초마다 다시 시도합니다.
  const [connectFailed, setConnectFailed] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    const connect = () => {
      window.clearTimeout(timer)
      signInAnonymously(auth).catch(() => {
        setConnectFailed(true)
        timer = window.setTimeout(() => { if (!auth.currentUser) connect() }, 10_000)
      })
    }
    const stop = onAuthStateChanged(auth, (next) => {
      setUser(next)
      if (next) {
        window.clearTimeout(timer)
        setConnectFailed(false)
      } else connect()
    })
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [])

  // 새로고침 후: 이 기기에서 들어왔던 학번이 여전히 내 계정이면 자동으로 다시 들어옵니다.
  useEffect(() => {
    if (!user || isAdmin || me) return
    const saved = readMe()
    if (!saved) return
    void loadOwnAccount(saved).then((account) => {
      if (account === 'offline') return
      if (account) setMe(account)
      else writeMe(null)
    })
  }, [user, isAdmin, me])

  // 랭킹 닉네임은 학생이 쓰지 않고 자동으로 지어 줍니다(욕설·비하 닉네임 방지). 누가 누구인지는 운영진 화면에서만 보입니다.
  const BUSY = '사람이 몰려서 이름을 못 정했어요. 잠시 뒤 다시 눌러 주세요.'

  const enter = async (input: { studentId: string; name: string }) => {
    const studentId = input.studentId.trim()
    const name = input.name.trim()
    if (!/^\d{5}$/.test(studentId)) return '학번은 숫자 5자리로 써 주세요. (예: 1학년 3반 5번 → 10305)'
    if (!name) return '이름을 써 주세요.'
    // 다시 들어오는 학생은 원래 닉네임을 그대로 쓰고, 이 이름은 처음 등록할 때만 씁니다.
    const nickname = await pickFreeNickname((candidate) => isNicknameTaken(candidate))
    if (!nickname) return BUSY
    const result = await enterStudent({ studentId, name, nickname }, async (candidate) => ((await isNicknameTaken(candidate)) ? BUSY : null))
    if (!result.ok) return result.message
    setMe(result.account)
    writeMe(result.account.studentId)
    if (window.location.hash.startsWith('#try=')) window.history.replaceState(null, '', window.location.pathname + window.location.search)
    return null
  }

  const reroll = async () => {
    if (!me) return '먼저 등록해 주세요.'
    const nickname = await pickFreeNickname((candidate) => isNicknameTaken(candidate, me.studentId), me.nickname)
    if (!nickname) return BUSY
    const failed = await renameStudent(me, nickname)
    if (failed) return failed
    setMe({ ...me, nickname })
    return null
  }

  const leave = () => {
    setMe(null)
    writeMe(null)
  }

  const shopSign = (
    <div className="shop-sign">
      <p className="eyebrow hero-clubs">리틀엔지니어랩 <span>×</span> 보드게임동아리 <span>×</span> 국제이해문화탐구반</p>
      <h1><span className="sign-name">배정상회</span>{!lab && mode === 'admin' && <em className="sign-owner">사장님 전용</em>}</h1>
      <p className={`sign-slogan ${!lab && mode === 'admin' ? 'phone-hide' : ''}`}>게임 한 판, 팝콘 한 봉!</p>
    </div>
  )

  return (
    <div className="app-shell">
      <header className="topbar">
        {/* 컴퓨터(넓은 화면)에서는 같은 간판을 맨 위 줄 탭 옆에 답니다. 폰에서는 아래 hero 간판만 보입니다(retro.css). */}
        <div className={`hero hero-top ${!lab && mode === 'admin' ? 'compact' : ''}`}>{shopSign}</div>
        <div className="header-actions">
          <ModeSwitcher mode={lab ? ('' as AppMode) : mode} onChange={(next) => { setLab(false); setMode(next) }} />
        </div>
      </header>

      <main>
        {/* 운영진 화면은 일하는 화면이라 제목을 작게 줄이고, 오른쪽에 잠그기 버튼을 둡니다. */}
        <section className={`hero ${!lab && mode === 'admin' ? 'compact' : ''}`}>
          {shopSign}
          {!lab && mode === 'admin' && isAdmin && (
            <div className="hero-side">
              <button className="live-reset" onClick={() => void signOut(auth)}>사장님 화면 잠그기</button>
            </div>
          )}
        </section>

        {!lab && mode !== 'admin' && <NoticeBanner />}

        {lab && (
          <>
            <TaskPlayground />
            <a className="playground-back" href="#" onClick={(event) => { event.preventDefault(); setLab(false); setMode('student') }}>← 축제 화면으로 돌아가기</a>
          </>
        )}

        {!lab && mode === 'student' && (
          <>
            <VisitorSteps />
            {connectFailed && !user && <p className="live-error" role="alert">연결이 잘 안 돼요. 와이파이를 끄고 데이터로 바꿔 보세요. 10초마다 저절로 다시 연결해요.</p>}
            {isAdmin ? (
              <div className="live-message" role="status">이 기기는 사장님(운영진)으로 로그인되어 있어요. 사장님 화면에서 잠그면 손님 화면을 쓸 수 있어요.</div>
            ) : (
              <StudentIdBox me={me} busy={!user} onEnter={enter} onReroll={reroll} onLeave={leave} prefill={tryPrefill} />
            )}
          </>
        )}

        {!lab && mode === 'admin' && !isAdmin && <AdminLock />}

        {!lab && mode === 'ranking' && <RankingBoard />}

        {isAdmin && <AdminRankingSync />}

        {/* 운영진 화면 순서: 코인 승인·교환권 스캔(자주 쓰는 것) → 코인 직접 지급 → 재고 품목 → 간식 메뉴 → 학생 등록 관리 → 비밀번호 바꾸기 */}
        {!lab && (mode === 'student' || (mode === 'admin' && isAdmin)) && <FestivalLive mode={mode} me={isAdmin ? null : me} isAdmin={isAdmin} />}

        {!lab && mode === 'admin' && isAdmin && (
          <div className="admin-tools admin-tools-after">
            <AdminNotice />
            <AdminGrant roster={admin.roster} accounts={admin.accounts} grants={admin.grants} />
            <AdminInventory />
            <AdminMenus vouchers={admin.vouchers} vouchersLoaded={admin.vouchersLoaded} />
            <AdminRoster roster={admin.roster} accounts={admin.accounts} onAddRoster={saveRoster} onReset={resetStudent} onRemove={removeStudentRecords} onResetAll={resetAllStudents} />
            <AdminPrints />
            <AdminPasswordChange />
          </div>
        )}

      </main>

      <footer>
        <span>2026 학교 축제 프로젝트</span>
        <span className="footer-links">
          <a className="lab-link" href={`${import.meta.env.BASE_URL}original/`}>1차 활동 때 원래 화면</a>
          <a className="lab-link" href="#lab" onClick={() => { setLab(true); window.scrollTo(0, 0) }}>함수 결과 그대로 보기</a>
        </span>
      </footer>
    </div>
  )
}

export default App

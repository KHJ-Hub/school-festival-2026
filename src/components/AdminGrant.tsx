import { useEffect, useState } from 'react'
import { cancelDirectGrant, grantCoinsDirect, saveRankingSettings, useAdminLog, useRankingSettings, type DirectGrant } from '../data/store'
import type { Account, RosterEntry } from './nicknameRules'
import { FoldButton, useFold } from './adminFold'
import { checkDirectGrant, findJobGrant, isJobGrant, KIND_LABEL, shortTime, type GrantKind } from './jobGrant'

/** 이 기기에서 마지막으로 적은 "지급한 사람" 이름(다음에 다시 안 쳐도 되게). 이름만 저장합니다. */
const GIVER_KEY = 'festival-giver'

function readGiver(): string {
  try {
    return localStorage.getItem(GIVER_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeGiver(name: string) {
  try {
    localStorage.setItem(GIVER_KEY, name)
  } catch {
    // 저장이 안 되는 브라우저는 다음에 다시 적으면 됩니다.
  }
}

/**
 * 교사 관리 파일: 운영진이 학번으로 코인을 바로 지급합니다.
 * - 종류: 알바 보상(학번당 1번, 랭킹에서 뺄 수 있음) / 기타(여러 번 가능, 랭킹에 들어감)
 * - 지급한 사람 이름은 꼭 적고, 지급·취소는 기록장에 남습니다(취소해도 기록은 안 지워짐).
 * 명단(또는 등록된 학생)에 있는 학번에게만 줄 수 있고, 지급 전에 이름을 확인합니다.
 */
export function AdminGrant({ roster, accounts, grants }: { roster: RosterEntry[]; accounts: Account[]; grants: DirectGrant[] }) {
  const [studentId, setStudentId] = useState('')
  const [open, setOpen] = useFold('grant')
  const [amount, setAmount] = useState(1)
  const [kind, setKind] = useState<GrantKind>('job')
  const [by, setBy] = useState(readGiver)
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const log = useAdminLog(true)
  const ranking = useRankingSettings(true)

  // 알림 문구는 4초 뒤 사라집니다(자리 차지하지 않게).
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 4000)
    return () => window.clearTimeout(timer)
  }, [message])

  const nameOf = (id: string) => roster.find((entry) => entry.studentId === id)?.name ?? accounts.find((account) => account.studentId === id)?.name

  const give = async () => {
    const id = studentId.trim()
    const giver = by.trim()
    const check = checkDirectGrant({ studentId: id, amount, kind, by: giver, grants, hasName: Boolean(nameOf(id)) })
    if (!check.ok) return setMessage(check.message)
    const name = nameOf(id)
    if (!window.confirm(`${id} ${name}에게 ${KIND_LABEL[kind]} ${amount} coin을 지급할까요?\n지급한 사람: ${giver}${kind === 'job' ? '\n알바 보상은 학번당 1번만 줄 수 있어요.' : ''}`)) return
    try {
      await grantCoinsDirect(id, amount, note.trim(), kind, giver)
    } catch {
      // 알바는 이미 있으면 서버가 막습니다(다른 기기에서 동시에 준 경우 등). 그 밖에는 연결 문제로 봅니다.
      return setMessage(kind === 'job' ? '지급하지 못했어요. 이미 알바 코인을 받았거나 인터넷 연결이 불안정해요. 아래 기록을 확인해 주세요.' : '지급하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
    writeGiver(giver)
    setMessage(`${name}에게 ${KIND_LABEL[kind]} ${amount} coin을 지급했어요.`)
    setStudentId('')
    setAmount(1)
    setNote('')
  }

  const cancel = async (grant: DirectGrant) => {
    const giver = by.trim()
    if (!giver) return setMessage('취소한 사람이 남도록 위의 "지급한 사람"에 이름을 써 주세요.')
    if (!window.confirm(`${grant.studentId} ${nameOf(grant.studentId) ?? ''}에게 준 ${grant.amount} coin 지급을 취소할까요?\n취소해도 기록장에는 남아요.`)) return
    try {
      await cancelDirectGrant(grant, giver)
      writeGiver(giver)
      setMessage('지급을 취소했어요.')
    } catch {
      setMessage('취소하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
  }

  const toggleRanking = async (includeJob: boolean) => {
    try {
      await saveRankingSettings(includeJob)
      setMessage(includeJob ? '알바 코인도 랭킹에 넣어요.' : '알바 코인은 랭킹에서 빼요.')
    } catch {
      setMessage('저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
  }

  const direct = grants.filter((grant) => grant.requestId === 'direct')
  const recent = [...direct]
    .sort((a, b) => (b.at?.toMillis() ?? Number.MAX_SAFE_INTEGER) - (a.at?.toMillis() ?? Number.MAX_SAFE_INTEGER))
    .slice(0, 5)
  const typed = studentId.trim()
  const already = kind === 'job' && /^\d{5}$/.test(typed) ? findJobGrant(direct, typed) : undefined
  const logRows = log.filter((row) => !search.trim() || row.studentId.includes(search.trim()))

  return (
    <article className={`panel live-section admin-roster ${open ? '' : 'folded'}`}>
      <div className="live-head">
        <div>
          <h2>코인 직접 지급</h2>
          <p>학번으로 코인을 바로 줘요. 알바 보상은 학번당 1번만 줄 수 있고, 지급한 사람 이름은 꼭 적어요. 메모는 비워 둬도 돼요.</p>
        </div>
        <FoldButton open={open} onToggle={setOpen} />
      </div>
      {open && (<>

      {message && <p className="live-message" role="status">{message}</p>}

      <div className="live-row">
        <label className="field">학번<input value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="90011" inputMode="numeric" maxLength={5} /></label>
        <label className="field narrow">코인<input type="number" min={1} max={100} value={amount} onChange={(event) => setAmount(Number(event.target.value))} /></label>
        <label className="field">종류
          <select value={kind} onChange={(event) => setKind(event.target.value as GrantKind)}>
            <option value="job">알바 (1번만)</option>
            <option value="etc">기타</option>
          </select>
        </label>
        <label className="field">지급한 사람 (필수)<input value={by} onChange={(event) => setBy(event.target.value)} placeholder="내 이름" maxLength={12} /></label>
        <label className="field wide">메모 (선택)<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="예: 부스 도우미" maxLength={30} /></label>
        <button className="primary-button" onClick={() => void give()}>지급하기</button>
      </div>
      {already && <p className="allow-check blocked">이 학번은 이미 알바 코인을 받았어요 ({already.amount} coin). 종류를 "기타"로 바꾸거나, 잘못 줬다면 아래에서 취소해 주세요.</p>}

      <label className="allow-check grant-switch">
        <input type="checkbox" checked={ranking.includeJob} disabled={!ranking.loaded} onChange={(event) => void toggleRanking(event.target.checked)} />
        {' '}랭킹에 알바 코인도 넣기 <small>(꺼 두면 알바 코인은 랭킹 점수에서 빠져요. 간식 교환에는 그대로 써요)</small>
      </label>

      {recent.length > 0 && (
        <>
          <h3>최근 직접 지급</h3>
          <ul className="live-list">
            {recent.map((grant) => (
              <li key={`${grant.studentId}-${grant.id}`}>
                <span>
                  {grant.studentId} {nameOf(grant.studentId) ?? ''} · {grant.amount} coin · {isJobGrant(grant) ? KIND_LABEL.job : KIND_LABEL.etc}{grant.note ? ` · ${grant.note}` : ''}
                  <small className="menu-stock">{shortTime(grant.at?.toMillis())}{grant.by ? ` · ${grant.by}` : ''}</small>
                </span>
                <button className="ghost" onClick={() => void cancel(grant)}>취소</button>
              </li>
            ))}
          </ul>
        </>
      )}

      <details className="live-fold">
        <summary>전체 기록 보기 (지급·취소 {log.length}건)</summary>
        <div className="live-row">
          <label className="field">학번으로 찾기<input value={search} onChange={(event) => setSearch(event.target.value)} inputMode="numeric" maxLength={5} placeholder="비우면 전체" /></label>
        </div>
        {logRows.length === 0 ? <p className="live-empty">기록이 없어요.</p> : (
          <ul className="live-list scan-log">
            {logRows.slice(0, 100).map((row) => (
              <li key={row.id}>
                <b>{shortTime(row.at?.toMillis())}</b>
                <span>
                  {row.action === 'cancel' ? '취소' : '지급'} · {row.studentId} {nameOf(row.studentId) ?? ''} · {row.amount} coin · {KIND_LABEL[row.kind] ?? row.kind}{row.note ? ` · ${row.note}` : ''} · {row.by}
                </span>
              </li>
            ))}
          </ul>
        )}
        {logRows.length > 100 && <p className="live-empty">최근 100건만 보여 줘요.</p>}
      </details>
      </>)}
    </article>
  )
}

import { useEffect, useState } from 'react'
import { saveNotice, useNotice } from '../data/store'
import { FoldButton, useFold } from './adminFold'

const MAX = 40
/** 자주 쓸 문구: 누르면 입력칸에 채워지고, [띄우기]를 눌러야 학생 화면에 나옵니다. */
const READY = ['팝콘을 튀기고 있어요. 조금만 기다려 주세요!', '마지막 입장은 오전 11시 30분이에요!', '곧 문을 닫아요. 교환권을 계산대로 가져오세요!']

/** 손님 화면과 순위판 위에 뜨는 공지 띠. 공지가 없으면 아무것도 그리지 않습니다. */
export function NoticeBanner() {
  const { text } = useNotice()
  if (!text) return null
  return <p className="shop-notice" role="status"><b>알림</b><span>{text}</span></p>
}

/** 교사 관리 파일: 사장님 화면의 공지 칸. */
export function AdminNotice() {
  const { text, loaded } = useNotice()
  const [open, setOpen] = useFold('notice')
  const [draft, setDraft] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!note) return
    const timer = window.setTimeout(() => setNote(''), 4000)
    return () => window.clearTimeout(timer)
  }, [note])

  const save = async (next: string, done: string) => {
    try {
      await saveNotice(next)
      setNote(done)
      setDraft('')
    } catch {
      setNote('저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
  }

  return (
    <article className={`panel live-section ${open ? '' : 'folded'}`}>
      <div className="live-head">
        <div>
          <h2>공지</h2>
          <p>{text ? `지금 떠 있는 공지: ${text}` : '손님 화면과 순위판 맨 위에 한 줄 공지를 띄워요.'}</p>
        </div>
        <FoldButton open={open} onToggle={setOpen} />
      </div>
      {open && (<>
        {note && <p className="live-message" role="status">{note}</p>}
        <form className="live-row" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) void save(draft.trim(), '공지를 띄웠어요.') }}>
          <label className="field wide">공지 내용 (최대 {MAX}자)<input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={MAX} placeholder="예: 팝콘 10분 뒤에 나와요!" /></label>
          <button className="primary-button" type="submit" disabled={!loaded || !draft.trim()}>띄우기</button>
        </form>
        <div className="notice-ready">
          {READY.map((sentence) => <button type="button" key={sentence} onClick={() => setDraft(sentence)}>{sentence}</button>)}
          {text && <button type="button" className="ghost" onClick={() => void save('', '공지를 내렸어요.')}>지금 공지 내리기</button>}
        </div>
      </>)}
    </article>
  )
}

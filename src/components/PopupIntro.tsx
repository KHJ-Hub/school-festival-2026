import './PopupIntro.css'

/** ○×퀴즈 글씨: 글꼴에서 ×가 ○보다 작게 나와서, 같은 크기의 도형으로 직접 그립니다. */
function OX() {
  return (
    <>
      <svg className="ox-o" viewBox="0 0 40 40" role="img" aria-label="오"><path d="M13 5 H27 L35 13 V27 L27 35 H13 L5 27 V13 Z" fill="none" stroke="currentColor" strokeWidth="7" /></svg>
      <svg className="ox-x" viewBox="0 0 40 40" role="img" aria-label="엑스"><path d="M6 6 L34 34 M34 6 L6 34" fill="none" stroke="currentColor" strokeWidth="7.5" strokeLinecap="square" /></svg>
    </>
  )
}

/** 교사 관리 파일: 연합 부스 기획서(친환경 스마트 팝업스토어)의 안내 내용을 화면에 보여 줍니다. */
const STEPS = [
  { no: '첫째', title: '줄서기 등록 또는 바로 입장', desc: '손님이 많으면 대기 등록, 입장하면 기본 코인을 하나 받아요.', tone: 'green' },
  { no: '둘째', title: <><OX />퀴즈 맞히고 코인 받기</>, desc: '퀴즈를 맞히면 코인을 하나 더 받아요.', tone: 'orange' },
  { no: '셋째', title: '보드게임으로 코인 따기', desc: '코인을 서로 걸고 보드게임으로 겨뤄서 따요.', tone: 'blue' },
  { no: '넷째', title: '모바일 교환권 받기', desc: '모은 코인을 모바일 교환권으로 바꿔요.', tone: 'green' },
  { no: '다섯째', title: '상품으로 바꾸기', desc: '교환권을 가져오면 상품으로 바꿔 드려요.', tone: 'purple' },
]

export function VisitorSteps() {
  return (
    <section className="popup-intro" aria-label="관람객 체험 단계">
      <details className="popup-card popup-fold">
        <summary><h2>배정상회 이용법</h2></summary>
        <p className="popup-hours">
          <span><b>영업</b>12월 29일(화) 오전 10시 ~ 낮 12시</span>
          <span><b>마지막 입장</b>오전 11시 30분</span>
        </p>
        <ol className="popup-steps">
          {STEPS.map((step) => (
            <li key={step.no} className={step.tone}>
              <b>{step.no}</b>
              <strong>{step.title}</strong>
              <span>{step.desc}</span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}

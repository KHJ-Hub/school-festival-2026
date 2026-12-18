import { FoldButton, useFold } from './adminFold'

const BASE = import.meta.env.BASE_URL

export function AdminPrints() {
  const [open, setOpen] = useFold('prints')

  return (
    <article className={`panel live-section ${open ? '' : 'folded'}`}>
      <div className="live-head">
        <div>
          <h2>인쇄물</h2>
          <p>포스터와 명찰 내지를 열어서 인쇄해요.</p>
        </div>
        <FoldButton open={open} onToggle={setOpen} />
      </div>
      {open && (
        <ul className="print-links">
          <li><a className="primary-button" href={`${BASE}posters/index.html`} target="_blank" rel="noreferrer">포스터 (41장)</a></li>
          <li><a className="primary-button" href={`${BASE}posters/staff.html`} target="_blank" rel="noreferrer">점원·알바생 명찰 (3장)</a></li>
          <li className="print-tip">인쇄 창에서 "배경 그래픽"을 켜고, 명찰은 배율 100%로 뽑아요.</li>
        </ul>
      )}
    </article>
  )
}

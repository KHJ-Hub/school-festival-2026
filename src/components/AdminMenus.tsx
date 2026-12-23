import { useEffect, useState } from 'react'
import {
  addStockItem,
  adjustStockQty,
  countIssuedByMenu,
  newMenuId,
  removeStockItem,
  saveMenus,
  seedFestivalStock,
  setStockQty,
  useInventory,
  useMenus,
  type StoreMenu,
  type StoredVoucher,
} from '../data/store'
import { FoldButton, useFold } from './adminFold'
import { checkComponents, cleanComponents, componentsText, MAX_COMPONENTS, menuAvailability, type Components, type StockItem } from './stockRules'

/** 알림 문구는 4초 뒤 사라집니다(자리 차지하지 않게). */
function useNote(): [string, (text: string) => void] {
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!note) return
    const timer = window.setTimeout(() => setNote(''), 4000)
    return () => window.clearTimeout(timer)
  }, [note])
  return [note, setNote]
}

/**
 * 교사 관리 파일: 재고 품목(작은 팝콘, 음료 등). 수량은 여기에만 있고, 메뉴를 교환하면 구성품만큼 자동으로 줄어요.
 * 운영진이 교환을 취소하면 다시 늘어요. 메뉴에 들어간 품목은 지울 수 없어요.
 */
export function AdminInventory() {
  const { items, ready } = useInventory()
  const { menus } = useMenus()
  const [open, setOpen] = useFold('inventory')
  const [name, setName] = useState('')
  const [qty, setQty] = useState('0')
  const [note, setNote] = useNote()

  const run = async (job: () => Promise<unknown>, done: string) => {
    try {
      const result = await job()
      setNote(result === false ? '수량은 0보다 작게 만들 수 없어요.' : done)
    } catch {
      setNote('저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
  }

  const askQty = (item: StockItem) => {
    const answer = window.prompt(`"${item.name}" 지금 실제로 남은 수량을 써 주세요.\n(교환이 몰리는 중에는 +/− 버튼이 더 안전해요)`, String(item.qty))
    if (answer === null) return
    const value = Number(answer.trim())
    if (!Number.isInteger(value) || value < 0) return setNote('수량은 0 이상의 정수로 써 주세요.')
    void run(() => setStockQty(item.id, value), `${item.name} 수량을 ${value}개로 맞췄어요.`)
  }

  const remove = (item: StockItem) => {
    const using = menus.filter((menu) => (menu.components[item.id] ?? 0) > 0).map((menu) => menu.name)
    if (using.length > 0) return setNote(`${item.name}은(는) ${using.join(', ')} 메뉴에 들어 있어서 지울 수 없어요. 메뉴 구성을 먼저 바꿔 주세요.`)
    if (!window.confirm(`"${item.name}" 품목을 지울까요?`)) return
    void run(() => removeStockItem(item.id), `${item.name}을(를) 지웠어요.`)
  }

  const add = () => {
    const value = name.trim()
    const count = Number(qty)
    if (!value) return setNote('품목 이름을 써 주세요.')
    if (items.some((item) => item.name === value)) return setNote('같은 이름의 품목이 이미 있어요.')
    if (!Number.isInteger(count) || count < 0) return setNote('수량은 0 이상의 정수로 써 주세요.')
    void run(() => addStockItem(value, count, items.length), `${value} 품목을 추가했어요.`)
    setName('')
    setQty('0')
  }

  const seed = () => {
    const hasStock = items.length > 0
    const message = hasStock
      ? '축제 기본 구성으로 되돌릴까요?\n\n⚠ 지금 있는 모든 품목의 수량이 0으로 돌아가요. (다시 실제 수량을 넣어야 해요)\n품목 5개(팝콘 봉투, 맛보기 팝콘, 음료, 독도 메모지, 독도 지우개)와\n메뉴 6개(맛보기·작은 팝콘·큰 팝콘·작은 세트·큰 세트·풀세트)로 바뀌어요. 작은 팝콘은 1봉, 큰 팝콘은 2봉이에요.\n직접 추가한 메뉴는 메뉴 목록에서 사라져요(직접 추가한 품목은 남고, 예전 "큰 팝콘" 품목은 지워져요). 이미 받은 교환권은 그대로예요.'
      : '축제 기본 구성으로 채울까요?\n\n품목 5개(팝콘 봉투, 맛보기 팝콘, 음료, 독도 메모지, 독도 지우개)를 수량 0으로 만들고,\n메뉴 목록을 맛보기·작은 팝콘·큰 팝콘·작은 세트·큰 세트·풀세트로 바꿔요.\n지금 있는 메뉴 목록은 이 구성으로 바뀌어요.'
    if (!window.confirm(message)) return
    void run(seedFestivalStock, hasStock ? '축제 기본 구성으로 되돌렸어요. 품목마다 실제 수량을 다시 넣어 주세요.' : '축제 기본 구성을 넣었어요. 품목마다 실제 수량을 넣어 주세요.')
  }

  return (
    <article className={`panel live-section admin-roster ${open ? '' : 'folded'}`}>
      <div className="live-head">
        <div>
          <h2>재고 품목</h2>
          <p>수량은 품목에만 넣어요. 메뉴를 교환하면 구성품 수량이 함께 줄고, 교환을 취소하면 다시 늘어요. 하나라도 모자라면 그 품목이 들어간 메뉴는 자동으로 품절이에요.</p>
        </div>
        <FoldButton open={open} onToggle={setOpen} />
      </div>
      {open && (<>
      {note && <p className="live-message" role="status">{note}</p>}

      {ready && items.length === 0 && (
        <div className="reset-all">
          <p className="allow-help">아직 품목이 없어요. 축제 기본 구성(품목 5개 + 메뉴 6개)을 한 번에 넣을 수 있어요.</p>
          <button className="primary-button" onClick={seed}>축제 기본 구성 넣기</button>
        </div>
      )}

      <ul className="live-list">
        {items.map((item) => (
          <li key={item.id}>
            <span>{item.name} · <b className={`live-status ${item.qty === 0 ? 'rejected' : 'approved'}`}>{item.qty}개</b></span>
            <span className="live-buttons">
              <button onClick={() => void run(() => adjustStockQty(item.id, -1), `${item.name} 1개를 뺐어요.`)} disabled={item.qty === 0} aria-label={`${item.name} 1개 빼기`}>−1</button>
              <button onClick={() => void run(() => adjustStockQty(item.id, 1), `${item.name} 1개를 더했어요.`)} aria-label={`${item.name} 1개 더하기`}>+1</button>
              <button onClick={() => void run(() => adjustStockQty(item.id, 10), `${item.name} 10개를 더했어요.`)} aria-label={`${item.name} 10개 더하기`}>+10</button>
              <button onClick={() => askQty(item)}>수량</button>
              <button className="ghost" onClick={() => remove(item)}>삭제</button>
            </span>
          </li>
        ))}
        {ready && items.length === 0 && <li><span>품목이 없어요.</span></li>}
      </ul>

      {ready && items.length > 0 && (
        <div className="reset-all">
          <p className="allow-help">재고를 처음 상태(품목 5개·수량 0, 메뉴 6개)로 되돌리고 싶을 때 눌러요. 누르면 확인 창이 한 번 떠요.</p>
          <button className="ghost" onClick={seed}>축제 기본 구성으로 되돌리기</button>
        </div>
      )}

      <h3>품목 추가</h3>
      <div className="live-row">
        <label className="field wide">품목 이름<input value={name} onChange={(event) => setName(event.target.value)} placeholder="예: 독도 스티커" maxLength={20} /></label>
        <label className="field narrow">수량<input type="number" min={0} value={qty} onChange={(event) => setQty(event.target.value)} /></label>
        <button className="primary-button" onClick={add}>품목 추가</button>
      </div>
      </>)}
    </article>
  )
}

/** 구성품 고르기: 품목마다 개수를 넣어요(0이면 안 들어감). 최대 4종류. */
function ComponentPicker({ items, value, onChange }: { items: StockItem[]; value: Components; onChange: (next: Components) => void }) {
  if (items.length === 0) return <p className="live-empty">먼저 위 "재고 품목"에 품목을 넣어 주세요.</p>
  const kinds = Object.values(cleanComponents(value)).length
  return (
    <div className="component-picker">
      {items.map((item) => (
        <label key={item.id} className="field narrow">
          {item.name}
          <input type="number" min={0} max={9} value={value[item.id] ?? 0} onChange={(event) => onChange({ ...value, [item.id]: Math.max(0, Math.trunc(Number(event.target.value) || 0)) })} />
        </label>
      ))}
      <p className={`allow-check ${kinds > MAX_COMPONENTS ? 'blocked' : ''}`}>구성품 {kinds}종류 (최대 {MAX_COMPONENTS}종류)</p>
    </div>
  )
}

/**
 * 교사 관리 파일: 운영진 화면의 간식 메뉴(가격과 구성품, 판매 중지, 추가, 삭제).
 * 재고 품절은 품목 수량으로 자동 계산하고, [판매 중지]는 운영진이 손으로 멈출 때 써요.
 * 메뉴를 지우거나 구성을 바꿔도 이미 발급된 교환권은 그대로 남고, 취소하면 교환권에 적힌 구성대로 재고가 돌아와요.
 */
export function AdminMenus({ vouchers, vouchersLoaded }: { vouchers: StoredVoucher[]; vouchersLoaded: boolean }) {
  const { menus, status } = useMenus()
  const { items } = useInventory()
  const [open, setOpen] = useFold('menus')
  const [name, setName] = useState('')
  const [cost, setCost] = useState(1)
  const [components, setComponents] = useState<Components>({})
  const [editing, setEditing] = useState<{ id: string; cost: number; components: Components } | null>(null)
  const [note, setNote] = useNote()
  const issued = countIssuedByMenu(vouchers)

  const save = async (next: StoreMenu[], done: string) => {
    if (status === 'loading') return setNote('메뉴를 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요.')
    try {
      await saveMenus(next)
      setNote(done)
      return true
    } catch {
      setNote('저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
      return false
    }
  }

  const checkCost = (value: number) => (Number.isInteger(value) && value >= 1 && value <= 20 ? null : '가격은 1~20코인 사이 정수로 써 주세요.')

  const saveEdit = async () => {
    if (!editing) return
    const problem = checkCost(editing.cost) ?? checkComponents(editing.components)
    if (problem) return setNote(problem)
    const menu = menus.find((item) => item.id === editing.id)
    if (await save(menus.map((item) => (item.id === editing.id ? { ...item, cost: editing.cost, components: cleanComponents(editing.components) } : item)), `${menu?.name ?? '메뉴'}를 바꿨어요.`)) setEditing(null)
  }

  const remove = (menu: StoreMenu) => {
    if (!window.confirm(`"${menu.name}" 메뉴를 지울까요? 이미 받은 교환권은 그대로 남아요.`)) return
    void save(menus.filter((item) => item.id !== menu.id), `${menu.name}을(를) 지웠어요.`)
  }

  const add = () => {
    const value = name.trim()
    if (!value) return setNote('메뉴 이름을 써 주세요.')
    if (menus.some((menu) => menu.name === value)) return setNote('같은 이름의 메뉴가 이미 있어요.')
    const problem = checkCost(cost) ?? checkComponents(components)
    if (problem) return setNote(problem)
    void save([...(status === 'ready' ? menus : []), { id: newMenuId(), name: value, cost, enabled: true, components: cleanComponents(components) }], `${value} 메뉴를 추가했어요.`)
    setName('')
    setCost(1)
    setComponents({})
  }

  return (
    <article className={`panel live-section admin-roster ${open ? '' : 'folded'}`}>
      <div className="live-head">
        <div>
          <h2>간식 메뉴</h2>
          <p>메뉴는 가격과 구성품만 정해요. 구성품 재고가 하나라도 모자라면 학생 화면에 자동으로 "품절"로 보여요. [판매 중지]는 손으로 잠깐 멈출 때 써요.</p>
        </div>
        <FoldButton open={open} onToggle={setOpen} />
      </div>
      {open && (<>

      {note && <p className="live-message" role="status">{note}</p>}

      <ul className="live-list">
        {menus.map((menu) => {
          const stock = menuAvailability(menu, items)
          const label = !menu.enabled ? '판매 중지' : stock.ok ? '판매 중' : `품절 · ${stock.reason}`
          const isEditing = editing?.id === menu.id
          return (
            <li key={menu.id} className={menu.enabled && stock.ok || isEditing ? '' : 'sold-out'}>
              <span>
                {menu.name} · {menu.cost} coin · <b className={`live-status ${menu.enabled && stock.ok ? 'approved' : 'rejected'}`}>{label}</b>
                <small className="menu-stock">{componentsText(menu.components, items)}{vouchersLoaded ? ` · 발급 ${issued[menu.id] ?? 0}장` : ''}</small>
                {isEditing && (
                  <span className="menu-edit">
                    <label className="field narrow">가격(코인)<input type="number" min={1} max={20} value={editing.cost} onChange={(event) => setEditing({ ...editing, cost: Number(event.target.value) })} /></label>
                    <ComponentPicker items={items} value={editing.components} onChange={(next) => setEditing({ ...editing, components: next })} />
                    <span className="live-buttons">
                      <button onClick={() => void saveEdit()}>저장</button>
                      <button className="ghost" onClick={() => setEditing(null)}>그만두기</button>
                    </span>
                  </span>
                )}
              </span>
              {!isEditing && (
                <span className="live-buttons">
                  <button onClick={() => void save(menus.map((item) => (item.id === menu.id ? { ...item, enabled: !menu.enabled } : item)), menu.enabled ? `${menu.name} 판매를 멈췄어요.` : `${menu.name}을(를) 다시 팔아요.`)}>{menu.enabled ? '판매 중지' : '다시 판매'}</button>
                  <button onClick={() => setEditing({ id: menu.id, cost: menu.cost, components: { ...menu.components } })}>가격·구성</button>
                  <button className="ghost" onClick={() => remove(menu)}>삭제</button>
                </span>
              )}
            </li>
          )
        })}
      </ul>

      <h3>메뉴 추가</h3>
      <div className="live-row">
        <label className="field wide">메뉴 이름<input value={name} onChange={(event) => setName(event.target.value)} placeholder="예: 독도 세트" maxLength={20} /></label>
        <label className="field narrow">가격(코인)<input type="number" min={1} max={20} value={cost} onChange={(event) => setCost(Number(event.target.value))} /></label>
      </div>
      <ComponentPicker items={items} value={components} onChange={setComponents} />
      <div className="live-row">
        <button className="primary-button" onClick={add}>메뉴 추가</button>
      </div>
      </>)}
    </article>
  )
}

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { StoredVoucher } from '../data/store'
import { Barcode } from './Barcode'
import { SnackIcon } from './SnackIcon'
import { snackEmoji } from './VoucherArt'

/** 기프티콘처럼 바코드를 화면 가득 보여 줍니다. printing이면 교환권이 기계에서 뽑혀 나오는 효과가 붙습니다. */
export function VoucherBig({ voucher, menuName, printing, onClose }: { voucher: StoredVoucher; menuName: string; printing: boolean; onClose: () => void }) {
  // 보여 주는 동안 화면이 저절로 꺼지지 않게 합니다(안 되는 폰은 그냥 넘어감).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let closed = false
    navigator.wakeLock?.request('screen').then((next) => {
      if (closed) void next.release()
      else lock = next
    }).catch(() => undefined)
    return () => {
      closed = true
      void lock?.release()
    }
  }, [])

  useEffect(() => {
    if (printing) navigator.vibrate?.([30, 60, 30, 60, 30, 60, 30, 500, 120])
  }, [printing])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const ready = voucher.status === 'issued'
  return createPortal(
    <div className={`voucher-big ${printing ? 'printing' : ''}`} role="dialog" aria-modal="true" aria-label={`${menuName} 교환권 크게 보기`}>
      <div className="voucher-big-slot" aria-hidden="true" />
      <div className="voucher-big-window">
        <div className="voucher-big-ticket">
          <p className="ticket-label"><span>배정상회</span><b>교환권</b></p>
          <div className="voucher-big-menu">
            <span className="voucher-big-art" aria-hidden="true"><SnackIcon menuName={menuName} fallback={snackEmoji(menuName)} /></span>
            <strong>{menuName}</strong>
            {printing && ready && <span className="voucher-big-seal" aria-hidden="true">배정<br />상회</span>}
          </div>
          {ready ? (
            <>
              <Barcode value={voucher.id} />
              <p className="voucher-big-code">{voucher.id}</p>
              <p className="voucher-big-help">계산대에서 이 화면을 보여 주세요.<br />잘 안 찍히면 화면을 밝게 해 주세요.</p>
            </>
          ) : (
            <p className="voucher-big-done" role="status">{voucher.status === 'used' ? <><b>사용 완료</b>맛있게 드세요!</> : <><b>취소됨</b>계산대에 물어봐 주세요.</>}</p>
          )}
        </div>
      </div>
      <button type="button" className="voucher-big-close" onClick={onClose} autoFocus>닫기</button>
    </div>,
    document.body,
  )
}

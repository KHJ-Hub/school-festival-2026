/**
 * 교사 관리 파일: 모바일 교환권 윗부분(옛날 종이 교환권 모양). 메뉴 이름에 맞는 간식 이모지를 보여 주고,
 * 사용·취소된 교환권에는 도장을 찍습니다. 그림은 이모지와 CSS로만 만들어 저작권 걱정이 없습니다.
 */
import { SnackIcon } from './SnackIcon'

/**
 * 메뉴 이름 → 간식 이모지. 위에서부터 먼저 맞는 줄을 씁니다.
 * 새 메뉴를 만들면 이 표에 한 줄 추가하면 됩니다. (예: [/떡볶이/, '🌶️'])
 */
const SNACK_EMOJI: Array<[RegExp, string]> = [
  [/세트|꾸러미|선물|시크릿/, '🎁'],
  [/음료|주스|에이드|콜라|사이다|탄산|우유|라떼|커피|물$/, '🥤'],
  [/맛보기|컵/, '🍿'],
  [/봉지|팝콘/, '🛍️'],
  [/솜사탕|막대사탕/, '🍭'],
  [/사탕|젤리|캔디/, '🍬'],
  [/초코|초콜릿/, '🍫'],
  [/쿠키|과자|비스킷/, '🍪'],
  [/아이스|빙수|아이스크림/, '🍧'],
  [/떡|경단/, '🍡'],
  [/핫도그|소시지/, '🌭'],
  [/빵|도넛/, '🍩'],
]
const FALLBACK = ['🍘', '🍙', '🧃', '🍮', '🥨', '🧁']

export function snackEmoji(menuName: string): string {
  const hit = SNACK_EMOJI.find(([pattern]) => pattern.test(menuName))
  if (hit) return hit[1]
  // 표에 없는 메뉴도 이름마다 늘 같은 이모지가 나오게 합니다.
  const sum = [...menuName].reduce((total, char) => total + char.charCodeAt(0), 0)
  return FALLBACK[sum % FALLBACK.length]!
}

export function VoucherArt({ menuName, status }: { menuName: string; status: 'issued' | 'used' | 'cancelled' }) {
  return (
    <div className="voucher-art ticket-top">
      <p className="ticket-label"><span>배정상회</span><b>교환권</b></p>
      <span className="ticket-emoji" aria-hidden="true"><SnackIcon menuName={menuName} fallback={snackEmoji(menuName)} /></span>
      {status !== 'issued' && <span className="voucher-stamp">{status === 'used' ? <>사용<br />완료</> : <>취소<br />됨</>}</span>}
    </div>
  )
}

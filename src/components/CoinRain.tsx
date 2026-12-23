import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const COINS = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37 + 5) % 96,
  delay: ((i * 53) % 90) / 100,
  time: 1.3 + ((i * 29) % 70) / 100,
  size: 26 + ((i * 17) % 22),
}))

/** 사장님이 적립을 승인하면(모은 코인이 늘면) 동전이 쏟아집니다. 화면을 처음 열 때의 코인은 세지 않습니다. */
export function CoinRain({ total, loaded }: { total: number; loaded: boolean }) {
  const before = useRef<number | null>(null)
  const [gain, setGain] = useState(0)

  useEffect(() => {
    if (!loaded) {
      before.current = null
      return
    }
    if (before.current !== null && total > before.current) {
      setGain(total - before.current)
      navigator.vibrate?.([60, 40, 60])
    }
    before.current = total
  }, [total, loaded])

  useEffect(() => {
    if (!gain) return
    const timer = window.setTimeout(() => setGain(0), 3400)
    return () => window.clearTimeout(timer)
  }, [gain])

  if (!gain) return null
  return createPortal(
    <div className="coin-rain" role="status">
      {COINS.map((coin, index) => (
        <i key={index} aria-hidden="true" style={{ left: `${coin.left}%`, width: coin.size, height: coin.size, animationDelay: `${coin.delay}s`, animationDuration: `${coin.time}s` }} />
      ))}
      <p><strong>+{gain} 코인</strong><span>적립 완료!</span></p>
    </div>,
    document.body,
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { findCheers, type Cheer, type CheerRow } from './cheerRules'

const PAPERS = Array.from({ length: 44 }, (_, i) => ({
  left: (i * 41 + 3) % 100,
  delay: ((i * 67) % 160) / 100,
  time: 2.4 + ((i * 31) % 140) / 100,
  color: ['#ffd84d', '#ff7a6b', '#fff4d6', '#7fd19b'][i % 4]!,
}))

/** 짧은 띠링 소리. 소리 파일 없이 브라우저가 직접 냅니다. */
function chime(audio: AudioContext, king: boolean) {
  const notes = king ? [523, 659, 784, 1047, 784, 1047] : [784, 1047]
  notes.forEach((pitch, index) => {
    const start = audio.currentTime + index * 0.13
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.type = 'square'
    tone.frequency.value = pitch
    volume.gain.setValueAtTime(0.07, start)
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.24)
    tone.connect(volume).connect(audio.destination)
    tone.start(start)
    tone.stop(start + 0.25)
  })
}

/** 순위가 바뀌면 순위판 위에 축하 화면을 차례로 띄웁니다. 처음 불러온 순위는 기준으로만 씁니다. */
export function RankCheer({ rows, loaded }: { rows: CheerRow[]; loaded: boolean }) {
  const before = useRef<CheerRow[] | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const [queue, setQueue] = useState<Cheer[]>([])
  const [sound, setSound] = useState(false)
  const now = queue[0]

  useEffect(() => {
    if (!loaded) return
    if (before.current) {
      const cheers = findCheers(before.current, rows)
      if (cheers.length > 0) setQueue((current) => [...current, ...cheers])
    }
    before.current = rows
  }, [rows, loaded])

  useEffect(() => {
    if (!now) return
    try {
      if (audio.current?.state === 'running') chime(audio.current, now.kind === 'king')
    } catch {
      // 소리가 안 나도 화면 효과는 그대로 보여 줍니다.
    }
    const timer = window.setTimeout(() => setQueue((current) => current.slice(1)), now.kind === 'king' ? 6000 : 4000)
    return () => window.clearTimeout(timer)
  }, [now])

  useEffect(() => () => { void audio.current?.close().catch(() => undefined); audio.current = null }, [])

  // 브라우저는 한 번 눌러야 소리를 허락합니다. 그래서 순위판을 열 때마다 켜 줘야 합니다.
  const toggleSound = useCallback(async () => {
    try {
      if (sound) {
        await audio.current?.suspend()
        return setSound(false)
      }
      audio.current ??= new AudioContext()
      await audio.current.resume()
      chime(audio.current, false)
      setSound(true)
    } catch {
      setSound(false)
    }
  }, [sound])

  return (
    <>
      <button type="button" className="cheer-sound" onClick={() => void toggleSound()} aria-pressed={sound}>{sound ? '🔊 소리 끄기' : '🔈 소리 켜기'}</button>
      {now && createPortal(
        <div key={`${now.nickname}-${now.rank}-${now.total}`} className={`rank-cheer ${now.kind}`} role="status">
          {now.kind === 'king' && PAPERS.map((paper, index) => (
            <i key={index} aria-hidden="true" style={{ left: `${paper.left}%`, background: paper.color, animationDelay: `${paper.delay}s`, animationDuration: `${paper.time}s` }} />
          ))}
          <div className="rank-cheer-card">
            <span>{now.kind === 'king' ? (now.tied ? '👑 공동 1위 등장!' : '👑 새로운 왕단골 탄생!') : '🎉 순위 상승!'}</span>
            <strong>{now.nickname}</strong>
            <b>{now.tied ? '공동 ' : ''}{now.rank}위 · {now.total}코인</b>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

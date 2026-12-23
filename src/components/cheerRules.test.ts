import { describe, expect, it } from 'vitest'
import { findCheers } from './cheerRules'

const row = (rank: number, nickname: string, total: number) => ({ rank, nickname, total })
const short = (cheers: ReturnType<typeof findCheers>) => cheers.map((cheer) => `${cheer.kind}:${cheer.nickname}:${cheer.rank}`)

describe('순위판 축하 효과', () => {
  const before = [row(1, '가', 9), row(2, '나', 7), row(3, '다', 5)]

  it('바뀐 게 없으면 축하하지 않는다', () => {
    expect(findCheers(before, before)).toEqual([])
  })
  it('코인을 모아 순위가 오르면 축하하고, 밀려난 사람은 축하하지 않는다', () => {
    expect(short(findCheers(before, [row(1, '가', 9), row(2, '다', 8), row(3, '나', 7)]))).toEqual(['up:다:2'])
  })
  it('코인이 늘어도 순위가 그대로면 축하하지 않는다', () => {
    expect(findCheers(before, [row(1, '가', 12), row(2, '나', 8), row(3, '다', 5)])).toEqual([])
  })
  it('새로 순위에 든 사람과 새 1위를 축하하고, 1위는 마지막에 나온다', () => {
    expect(short(findCheers(before, [row(1, '나', 11), row(2, '가', 9), row(3, '라', 6), row(4, '다', 5)]))).toEqual(['up:라:3', 'king:나:1'])
  })
  it('공동 1위가 되면 tied로 알려 주고, 거기서 혼자 1위가 되면 다시 축하한다', () => {
    const tied = [row(1, '가', 9), row(1, '나', 9), row(3, '다', 5)]
    expect(findCheers(before, tied)).toEqual([{ rank: 1, nickname: '나', total: 9, kind: 'king', tied: true }])
    expect(findCheers(tied, [row(1, '나', 10), row(2, '가', 9), row(3, '다', 5)])).toEqual([{ rank: 1, nickname: '나', total: 10, kind: 'king', tied: false }])
  })
  it('다른 이름 뽑기, 기록 취소로 저절로 오른 순위는 축하하지 않는다', () => {
    expect(findCheers(before, [row(1, '가', 9), row(2, '새이름', 7), row(3, '다', 5)])).toEqual([])
    expect(findCheers(before, [row(1, '나', 7), row(2, '다', 5)])).toEqual([])
    const full = Array.from({ length: 10 }, (_, i) => row(i + 1, `손님${i}`, 20 - i))
    const refilled = [...full.slice(1).map((item) => ({ ...item, rank: item.rank - 1 })), row(10, '열한번째', 3)]
    expect(findCheers(full, refilled)).toEqual([])
  })
  it('첫 손님은 바로 1위로 축하한다', () => {
    expect(short(findCheers([], [row(1, '가', 1)]))).toEqual(['king:가:1'])
  })
})

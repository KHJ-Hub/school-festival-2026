import { describe, expect, it } from 'vitest'
import { withTiedRanks } from './rankTies'

const row = (total: number, rank: number) => ({ nickname: `n${total}-${rank}`, total, rank })

describe('동점이면 같은 순위', () => {
  it('10, 10, 8 → 1위, 1위, 3위', () => {
    expect(withTiedRanks([row(10, 1), row(10, 2), row(8, 3)]).map((r) => r.rank)).toEqual([1, 1, 3])
  })
  it('동점이 없으면 순서대로 1, 2, 3', () => {
    expect(withTiedRanks([row(9, 1), row(7, 2), row(5, 3)]).map((r) => r.rank)).toEqual([1, 2, 3])
  })
  it('1등 동점이 많아도 모두 1위, 다음 사람은 사람 수 + 1위', () => {
    expect(withTiedRanks([row(6, 1), row(6, 2), row(6, 3), row(6, 4), row(4, 5)]).map((r) => r.rank)).toEqual([1, 1, 1, 1, 5])
  })
  it('빈 목록은 그대로', () => {
    expect(withTiedRanks([])).toEqual([])
  })
})

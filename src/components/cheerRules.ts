/**
 * 교사 관리 파일: 순위판 전광판 효과에서 "누구를 축하할지" 정하는 계산.
 * 코인이 늘어서 순위에 새로 들어오거나 오른 사람만 축하합니다(다른 사람 기록이 취소되어 저절로 오른 경우는 빼요).
 */
export type CheerRow = { rank: number; nickname: string; total: number }
export type Cheer = CheerRow & { kind: 'king' | 'up'; tied: boolean }

/** 순위판에 보이는 최대 인원 */
const BOARD_SIZE = 10

export function findCheers(before: CheerRow[], after: CheerRow[]): Cheer[] {
  const isTied = (rows: CheerRow[], rank: number) => rows.filter((row) => row.rank === rank).length > 1
  const lowest = before.length >= BOARD_SIZE ? Math.min(...before.map((row) => row.total)) : 0
  // 이름이 사라진 자리와 코인 수가 같은 새 이름은 "다른 이름 뽑기"를 한 같은 사람입니다.
  const goneTotals = before.filter((row) => !after.some((next) => next.nickname === row.nickname)).map((row) => row.total)

  const cheers = after.flatMap((row): Cheer[] => {
    const old = before.find((item) => item.nickname === row.nickname)
    const tied = isTied(after, row.rank)
    if (!old) {
      const renamed = goneTotals.indexOf(row.total)
      if (renamed >= 0) {
        goneTotals.splice(renamed, 1)
        return []
      }
      return row.total > lowest ? [{ ...row, tied, kind: row.rank === 1 ? 'king' : 'up' }] : []
    }
    if (row.total <= old.total) return []
    const becameKing = row.rank === 1 && (old.rank !== 1 || (isTied(before, 1) && !tied))
    if (becameKing) return [{ ...row, tied, kind: 'king' }]
    return row.rank < old.rank ? [{ ...row, tied, kind: 'up' }] : []
  })
  // 낮은 순위부터 보여 주고 1위를 마지막에 크게 보여 줍니다.
  return cheers.sort((a, b) => b.rank - a.rank)
}

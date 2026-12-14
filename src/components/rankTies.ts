/**
 * 교사 관리 파일: 동점이면 같은 순위로 보여 주기.
 * 학생 7번 함수는 동점이어도 1·2·3위 순서로 번호를 매기므로, 화면에 저장하기 전에 순위 숫자만 다시 계산합니다.
 * 방식: 나보다 코인이 많은 사람 수 + 1  (예: 10, 10, 8 → 1위, 1위, 3위)
 */
export function withTiedRanks<T extends { total: number; rank: number }>(rows: T[]): T[] {
  return rows.map((row) => ({ ...row, rank: 1 + rows.filter((other) => other.total > row.total).length }))
}

import type { CoinGrant } from '../tasks/taskTypes'

/**
 * 교사 관리 파일: 운영진 직접 지급의 종류(알바 / 기타)와 규칙.
 * - 알바 보상: 학번당 1번만. 랭킹에서 뺄 수 있습니다(운영진 화면 스위치, 기본은 뺌).
 * - 기타: 여러 번 가능하고 랭킹에 항상 들어갑니다(잘못 준 걸 바로잡는 지급 등).
 * 학생 과제 함수는 건드리지 않고, 함수에 넘기기 전에 지급 목록만 걸러 줍니다.
 */
export type GrantKind = 'job' | 'etc'

/** 알바 지급 문서의 고정 이름(students/{학번}/grants/job). 이미 있으면 보안 규칙이 덮어쓰기를 막아 학번당 1번이 됩니다. */
export const JOB_GRANT_ID = 'job'

/** 지급 목록에 오는 직접 지급 모양(종류·지급한 사람은 새 기록에만 있음). */
export type DirectGrantLike = CoinGrant & { note?: string; kind?: GrantKind; by?: string }

export const KIND_LABEL: Record<GrantKind, string> = { job: '알바 보상', etc: '기타' }

/**
 * 지급이 알바인지: 새 기록은 kind를 보고, 종류가 없는 예전 직접 지급은 메모에 "알바"가 있으면 알바로 봅니다.
 * 신청으로 받은 코인(requestId가 'direct'가 아님)은 알바가 아닙니다.
 */
export function isJobGrant(grant: DirectGrantLike): boolean {
  if (grant.requestId !== 'direct') return false
  if (grant.kind) return grant.kind === 'job'
  return (grant.note ?? '').includes('알바')
}

/** 이 학번이 이미 받은 알바 지급(없으면 undefined). */
export function findJobGrant<T extends DirectGrantLike>(grants: T[], studentId: string): T | undefined {
  return grants.find((grant) => grant.studentId === studentId && isJobGrant(grant))
}

/** 랭킹 계산에 넘길 지급 목록: 알바 포함이 꺼져 있으면 알바 지급만 뺍니다(간식 교환용 잔액·학생 화면 코인은 영향 없음). */
export function grantsForRanking<T extends DirectGrantLike>(grants: T[], includeJob: boolean): T[] {
  return includeJob ? grants : grants.filter((grant) => !isJobGrant(grant))
}

export type GrantCheck = { ok: true } | { ok: false; message: string }

/** 지급 전 화면 검사. 알바는 이미 받았으면 막고, 지급한 사람 이름은 꼭 있어야 합니다. */
export function checkDirectGrant(input: { studentId: string; amount: number; kind: GrantKind; by: string; grants: DirectGrantLike[]; hasName: boolean }): GrantCheck {
  if (!/^\d{5}$/.test(input.studentId)) return { ok: false, message: '학번은 숫자 5자리로 써 주세요.' }
  if (!input.hasName) return { ok: false, message: '명단에 없는 학번이에요. 학생 명단에 먼저 넣어 주세요.' }
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > 100) return { ok: false, message: '코인은 1~100 사이 정수로 써 주세요.' }
  if (!input.by.trim()) return { ok: false, message: '지급한 사람 이름을 써 주세요.' }
  if (input.kind === 'job') {
    const old = findJobGrant(input.grants, input.studentId)
    if (old) return { ok: false, message: `이미 알바 코인을 받았어요 (${old.amount} coin). 잘못 줬다면 아래에서 취소한 뒤 다시 주세요.` }
  }
  return { ok: true }
}

/** 밀리초 시각을 "12/7 14:05"처럼 짧게. 서버 시각이 아직 없으면 "방금". */
export function shortTime(millis: number | undefined): string {
  if (millis === undefined) return '방금'
  const date = new Date(millis)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

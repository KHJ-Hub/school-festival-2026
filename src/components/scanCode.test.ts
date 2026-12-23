import { describe, expect, it } from 'vitest'
import { readScanCode } from './scanCode'

describe('스캔한 글자를 교환권 코드로 바꾸기', () => {
  it('영어 입력이면 대문자로만 바꾼다', () => {
    expect(readScanCode(' wkshbrrf ')).toBe('WKSHBRRF')
  })
  it('한글 입력 상태로 찍혀도 같은 코드가 된다', () => {
    expect(readScanCode('자노ㅠㄱㄱㄹ')).toBe('WKSHBRRF')
    expect(readScanCode('ㅏ7ㄹ2ㅂ9뮤')).toBe('K7F2Q9AB')
  })
  it('쌍자음(Shift)·겹받침·겹모음도 되돌린다', () => {
    expect(readScanCode('ㄲㅆㅒ')).toBe('RTO')
    expect(readScanCode('ㄳㅘ')).toBe('RTHK')
    expect(readScanCode('닭')).toBe('EKFR')
  })
})

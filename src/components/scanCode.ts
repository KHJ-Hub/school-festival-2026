/**
 * 교사 관리 파일: 바코드 스캐너가 넣은 글자를 교환권 코드로 바꿉니다.
 * 스캐너는 키보드처럼 글자를 치기 때문에, 컴퓨터가 한글 입력 상태면 "RK7" 대신 "가7"처럼 들어옵니다.
 * 두벌식 자판에서 같은 자리에 있는 영어 글자로 되돌립니다.
 */
const LEADS = ['r', 'R', 's', 'e', 'E', 'f', 'a', 'q', 'Q', 't', 'T', 'd', 'w', 'W', 'c', 'z', 'x', 'v', 'g']
const VOWELS = ['k', 'o', 'i', 'O', 'j', 'p', 'u', 'P', 'h', 'hk', 'ho', 'hl', 'y', 'n', 'nj', 'np', 'nl', 'b', 'm', 'ml', 'l']
const TAILS = ['', 'r', 'R', 'rt', 's', 'sw', 'sg', 'e', 'f', 'fr', 'fa', 'fq', 'ft', 'fx', 'fv', 'fg', 'a', 'q', 'qt', 't', 'T', 'd', 'w', 'c', 'z', 'x', 'v', 'g']
/** 따로 떨어진 자음·모음(ㄱ~ㅣ) 순서대로 */
const SINGLES = ['r', 'R', 'rt', 's', 'sw', 'sg', 'e', 'E', 'f', 'fr', 'fa', 'fq', 'ft', 'fx', 'fv', 'fg', 'a', 'q', 'Q', 'qt', 't', 'T', 'd', 'w', 'W', 'c', 'z', 'x', 'v', 'g', ...VOWELS]

export function readScanCode(typed: string): string {
  return [...typed.normalize('NFC')].map((char) => {
    const code = char.charCodeAt(0)
    if (code >= 0xac00 && code <= 0xd7a3) {
      const index = code - 0xac00
      return LEADS[Math.floor(index / 588)]! + VOWELS[Math.floor((index % 588) / 28)]! + TAILS[index % 28]!
    }
    if (code >= 0x3131 && code <= 0x3163) return SINGLES[code - 0x3131]!
    return char
  }).join('').replace(/\s/g, '').toUpperCase()
}

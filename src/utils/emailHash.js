// 학생 이메일 → 알아볼 수 없는 짧은 값. 공동 데이터 세트(essayDataSets)는 반 학생들이 함께 읽는 문서라
// 이메일을 그대로 넣지 않고 이 값만 저장한다. 학생 기기는 자기 로그인 이메일을 같은 방식으로 바꿔 대조한다.
// 접두어(essay-data:)를 붙여 다른 서비스의 같은 해시와 겹치지 않게 했다.

export async function emailHash(email) {
  const norm = String(email || '').trim().toLowerCase()
  if (!norm) return ''
  const bytes = new TextEncoder().encode(`essay-data:${norm}`)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('')
}

import { describe, expect, it } from 'vitest'
import { absentRecipient, buildRawMail, buildResultMail, isMailAddress, mailBlockReason, markCid, resultOf } from './resultMail.js'

const template = { sections: [{ id: 's1', heading: '문항 1', maxScore: 5 }, { id: 's2', heading: '문항 2', maxScore: 3 }, { id: 's3', heading: '소감' }] }
const rubrics = { s1: { mode: 'deductions', aiNote: '비밀 모범답안', deductions: [{ id: 'u', text: '단위 <빠짐>', points: 0.5 }, { id: 'd', text: '자릿수', points: 0.5 }] } }
const sub = { status: 'submitted', studentEmail: 's1@school.kr', sections: { s1: { text: '답', score: 4.5, scoreChecks: ['u'] }, s2: { text: '', score: 0 }, s3: { text: '재밌었다' } } }
const decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))

describe('결과 메일', () => {
  it('모두 채점한 제출 학생만 보낼 수 있다', () => {
    expect(mailBlockReason(template, sub)).toBe('')
    expect(mailBlockReason(template, { ...sub, status: 'draft' })).toBe('미제출')
    expect(mailBlockReason(template, { ...sub, sections: { s1: { score: 1 } } })).toBe('채점 안 된 문항 1개')
    expect(mailBlockReason(template, { ...sub, studentEmail: '' })).toBe('이메일 없음')
    expect(mailBlockReason({ sections: [{ id: 's3' }] }, sub)).toBe('배점이 있는 문항 없음')
  })

  it('머리글을 바꿔 넣을 수 있는 주소는 받지 않는다', () => {
    for (const bad of ['a@b.kr\r\nBcc: x@y.kr', 'a@b.kr,c@d.kr', 'a <a@b.kr>', 'ab.kr', undefined]) expect(isMailAddress(bad)).toBe(false)
    expect(() => buildRawMail({ to: 'a@b.kr\nBcc: x@y.kr', subject: '', html: '', text: '', images: [] })).toThrow()
  })

  it('점수·이유·색연필을 담고 모범답안과 고르지 않은 감점은 담지 않는다', () => {
    const result = resultOf(template, rubrics, sub, true)
    expect([result.total, result.totalMax, ...result.rows.map(r => r.kind)]).toEqual([4.5, 8, 'partial', 'zero'])
    const mail = buildResultMail({ title: '<평가>', name: '홍길동', result, note: '수고\n했어요', link: 'https://x.kr/write/a' })
    expect(mail.html).toContain('단위 &lt;빠짐&gt;')
    expect(mail.html).toContain('&lt;평가&gt;')
    expect(mail.html).not.toContain('<평가>')
    expect(mail.html).toContain('수고<br>했어요')
    expect(mail.html).toContain(`cid:${markCid(result.rows[0])}`)
    expect(mail.html).toContain('답을 쓰지 않았습니다')
    expect(mail.text).toContain('[부분점수] 문항 1: 4.5 / 5점')
    expect(mail.html + mail.text).not.toMatch(/비밀|자릿수|소감/)
    expect(resultOf(template, rubrics, sub, false).rows[0].reason).toBeNull()
  })

  it('기본점수로 올린 총점과 원래 합계를 함께 적는다', () => {
    const low = { ...sub, sections: { s1: { text: '답', score: 1 }, s2: { text: '', score: 0 } } }
    const mailOf = assignment => buildResultMail({ title: '평가', name: '홍길동', result: resultOf(template, rubrics, low, false, assignment), note: '', link: 'x' })
    expect(mailOf({ baseScore: 3 }).text).toContain('총점 3 / 8점 (문항 점수 합 1점, 기본점수 3점 적용)')
    expect(mailOf({ baseScore: 3 }).html).toContain('기본점수 3점 적용')
    expect(mailOf({}).text).toContain('총점 1 / 8점\n')
  })

  it('미참여 학생은 준 점수만 보내고 확인 링크는 넣지 않는다', () => {
    const absent = absentRecipient('s9@school.kr', '최결석', 2)
    expect(mailBlockReason(template, absent)).toBe('')
    expect(mailBlockReason(template, absentRecipient('s9@school.kr', '최결석', 0))).toBe('')
    expect(mailBlockReason(template, absentRecipient('s9@school.kr', '최결석', undefined))).toBe('미참여 · 점수 없음')
    const mail = buildResultMail({ title: '평가', name: '최결석', result: resultOf(template, rubrics, absent, true, { baseScore: 3 }), note: '', link: '' })
    expect(mail.text).toContain('총점 2 / 8점 (응시하지 않아 부여된 점수)')
    expect(mail.html + mail.text).not.toMatch(/확인하기|로그인|href/)
  })

  it('링크만 보내면 점수가 들어가지 않는다', () => {
    const mail = buildResultMail({ title: '평가', name: '홍길동', result: null, note: '', link: 'https://x.kr/write/a' })
    expect(mail.html + mail.text).not.toMatch(/총점|cid:|문항 1/)
    expect(mail.html).toContain('https://x.kr/write/a')
  })

  it('한글 제목과 본문, 그림이 원문에서 그대로 되살아난다', () => {
    const subject = '[채점 결과] 천체운동과 중력 서·논술형 평가 😀 아주 긴 제목입니다'
    const raw = decode(buildRawMail({ to: 'a@b.kr', subject, html: '<p>안녕</p>', text: '안녕하세요', images: [{ cid: 'm@essay', data: 'QUJD' }] }))
    const head = raw.split('\r\n\r\n')[0]
    expect(head.split('\r\n').every(l => l.length <= 110)).toBe(true)
    expect([...head.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map(m => decode(m[1])).join('')).toBe(subject)
    expect(raw).toContain('Content-ID: <m@essay>')
    expect(decode(/text\/html[^]*?\r\n\r\n([^]*?)\r\n--/.exec(raw)[1])).toBe('<p>안녕</p>')
  })
})

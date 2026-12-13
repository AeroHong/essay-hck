// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { answerToken, buildPrompt, dataTableText, htmlToAiText, isAiGradable, parseReply, promptFileName, redactIdentity } from './aiGrading.js'
import { normalizeRubric } from './grading.js'
import { createMathHtml } from './mathExpression.js'

const criteria = normalizeRubric({ mode: 'criteria', criteria: [{ id: 'a', text: '식', points: 1 }, { id: 'b', text: '값', points: 2 }] })
const levels = normalizeRubric({ mode: 'levels', levels: [{ id: 'x', text: '완벽', points: 5 }, { id: 'y', text: '일부', points: 2 }] })
const num = normalizeRubric(undefined)
const makeTargets = (sectionId, rubric, max) => ['u1', 'u2', 'u3'].map((subId, i) => {
  const token = answerToken(subId, sectionId)
  return { subId, sectionId, label: sectionId, rubric, max, token, code: `S0${i + 1}-${token}` }
})
const T = makeTargets('sec1', num, 3)
const [c1, c2, c3] = T.map(t => t.code)

describe('답안 → AI용 글', () => {
  it('수식은 LaTeX로, 표와 줄바꿈은 읽을 수 있게, 그림은 자리만 남긴다', () => {
    const html = `<p>효율은 ${createMathHtml('\\frac{1}{4}')}이다.<br>끝</p><table><tbody><tr><td>A</td><td>2</td></tr></tbody></table><img src="https://x/a.png">`
    const { text, hasImage } = htmlToAiText(html)
    expect(text).toBe('효율은 $\\frac{1}{4}$ 이다.\n끝\nA / 2\n[그림]')
    expect(hasImage).toBe(true)
    expect(htmlToAiText(html, src => `이름(${src})`).text).toContain('[그림: 이름(https://x/a.png)]')
    expect(htmlToAiText('<p><br></p>').text).toBe('')
  })

  it('본문에 적힌 이름·학번을 가리되, 남의 두 글자 이름과 긴 숫자는 건드리지 않는다', () => {
    expect(redactIdentity('10101 강하늘, 김도윤과 이슬점 101012', { name: '강하늘', studentNo: '10101' }, ['강하늘', '김도윤', '이슬']))
      .toBe('○○○ ○○○, ○○○과 이슬점 101012')
  })

  it('글로 답하고 배점이 있는 문항만 보낸다', () => {
    expect(isAiGradable({ id: 'a', maxScore: 3 })).toBe(true)
    expect(isAiGradable({ id: 'a' })).toBe(false)
    expect(isAiGradable({ id: 'a', maxScore: 3, drawImage: { url: 'x' } })).toBe(false)
    expect(isAiGradable({ id: 'a', maxScore: 3, type: 'dataset' })).toBe(false)
  })
})

describe('보낼 글', () => {
  const base = { questionText: 'Q', max: 3, answers: [{ code: c1, text: '답' }] }

  it('문항별로 묶고 문항마다 그 방식의 기준을 넣는다', () => {
    const text = buildPrompt([
      { ...base, label: '1-1', rubric: criteria, answers: [{ code: c1, text: '첫 답' }, { code: c2, text: '둘째 답' }] },
      { ...base, label: '문항 2', rubric: levels, note: ' 단위 무시 ' }
    ])
    expect(text).toContain('모두 3줄')
    const [, first, second] = text.split(/━{8} [^━]+ ━{8}/)
    expect(first).toContain('2. 값 (2점)')
    expect(first).toContain('충족한 기준 번호')
    expect(first).toContain('둘째 답')
    expect(second).toContain('- 2점: 일부')
    expect(second).toContain('[교사의 추가 안내]\n단위 무시')
    expect(second).not.toContain('첫 답')
  })

  it('공통 안내가 있으면 답안보다 앞에 한 번만 넣는다', () => {
    const text = buildPrompt([{ ...base, label: '1', rubric: num }, { ...base, label: '2', rubric: num }], '단위를 틀리면 감점\n[그림: 공통그림-1]')
    expect(text.split('[평가 공통 안내]\n단위를 틀리면 감점')).toHaveLength(2)
    expect(text.indexOf('[평가 공통 안내]')).toBeLessThan(text.indexOf('━━ 1 ('))
    expect(buildPrompt([{ ...base, label: '1', rubric: num }])).not.toContain('공통 안내')
  })

  it('기준별 체크인데 기준이 비어 있으면 점수를 묻는다', () => {
    expect(buildPrompt([{ ...base, label: '1', rubric: normalizeRubric({ mode: 'criteria' }) }])).toContain('점수(숫자만)')
  })
})

describe('AI 답 읽기', () => {
  it('마크다운 표·코드 블록·탭이 섞여도 읽고, 머리글은 넘어간다', () => {
    const r = parseReply(`채점 결과입니다.\n\`\`\`\n| 번호 | 점수 | 근거 |\n|---|---|---|\n| **${c1}** | 2점 | 맞음 |\n${c2}\t1.5 / 3\t부분\n${c3} | 0 |\n\`\`\``, T)
    expect(r.suggestions).toEqual({ sec1: {
      u1: { score: 2, checks: [], reason: '맞음' }, u2: { score: 1.5, checks: [], reason: '부분' }, u3: { score: 0, checks: [], reason: '' }
    } })
    expect([r.count, r.problems, r.unknown]).toEqual([3, [], 0])
  })

  it('여러 문항의 답이 섞여 와도 문항·방식별로 나눠 넣는다', () => {
    const second = makeTargets('sec2', criteria, 3)
    const r = parseReply(`${second[0].code} | 1, 2 | 좋음\n${c1} | 1 | 일부\n${second[1].code} | 없음 | 무관\n${second[2].code} | 3 | ?`, [...T, ...second])
    expect(r.suggestions.sec1).toEqual({ u1: { score: 1, checks: [], reason: '일부' } })
    expect(r.suggestions.sec2).toEqual({ u1: { score: 3, checks: ['a', 'b'], reason: '좋음' }, u2: { score: 0, checks: [], reason: '무관' } })
    expect(r.problems).toHaveLength(1)
  })

  it('애매하거나 쓸 수 없는 점수는 짐작하지 않는다', () => {
    const r = parseReply(`${c1} | 4 | 초과\n${c2} | 3점 중 2점 | 애매\n${c3} | | 빈칸`, T)
    expect(r.count).toBe(0)
    expect(r.problems).toHaveLength(3)
    expect(parseReply(`${c1} | 3 | 없는 단계`, makeTargets('sec1', levels, 5)).problems).toHaveLength(1)
    expect(parseReply(`${c1} | 1 | 부분`, makeTargets('sec1', normalizeRubric({ mode: 'ox' }), 2)).problems).toHaveLength(1)
  })

  it('목록에 없는 번호는 받지 않고, 순번이 밀려도 꼬리표로 학생을 찾는다', () => {
    expect(parseReply(`S01-${answerToken('u1', 'other')} | 3 | 다른 평가`, T)).toMatchObject({ count: 0, unknown: 1 })
    expect(parseReply(`S09-${T[0].token} | 3 | 밀림`, T).suggestions.sec1.u1.score).toBe(3)
  })

  it('꼬리표가 겹치면 누구에게도 넣지 않는다', () => {
    expect(parseReply(`${c1} | 3 | ?`, [...T, { ...T[1], token: T[0].token }])).toMatchObject({ count: 0, unknown: 1 })
  })

  it('꼬리표는 150명 × 10문항에서도 겹치지 않는다', () => {
    const tokens = new Set()
    for (let s = 0; s < 10; s++) for (let u = 0; u < 150; u++) tokens.add(answerToken(`a1__user${u}`, `sec_${s}`))
    expect(tokens.size).toBe(1500)
  })
})

describe('감점 방식 연계', () => {
  const rubric = normalizeRubric({ mode: 'deductions', deductions: [{ id: 'u', text: '단위 틀림', points: 0.5 }, { id: 'f', text: '식 틀림', points: 2 }] })
  const D = makeTargets('sec1', rubric, 5)

  it('감점 번호를 묻고, 감점이 없는 답과 0점을 구별하게 한다', () => {
    const text = buildPrompt([{ label: '1', questionText: 'Q', max: 5, rubric, answers: [{ code: c1, text: '답' }] }])
    expect(text).toContain('1. 단위 틀림 (-0.5점)')
    expect(text).toContain('"만점"')
  })

  it('감점 번호로 점수를 계산하고, 뜻이 애매한 0은 받지 않는다', () => {
    const r = parseReply(`${c1} | 1, 2 | 단위와 식\n${c2} | 만점 | 좋음\n${c3} | 0점 | 무관`, D)
    expect(r.suggestions.sec1).toEqual({
      u1: { score: 2.5, checks: ['u', 'f'], reason: '단위와 식' }, u2: { score: 5, checks: [], reason: '좋음' }, u3: { score: 0, checks: [], reason: '무관' }
    })
    expect(parseReply(`${c1} | 0 | ?\n${c2} | -0.5 | ?\n${c3} | 3 | 없는 번호`, D)).toMatchObject({ count: 0, problems: [expect.any(String), expect.any(String), expect.any(String)] })
  })
})

describe('답안 파일 이름', () => {
  it('문항 번호를 넣고, 여러 문항이면 여러 문항이라고 쓴다', () => {
    expect(promptFileName('천체운동과 중력', ['문항 1'])).toBe('채점요청_천체운동과 중력_문항 1.txt')
    expect(promptFileName('평가', ['1-2'], 2)).toBe('채점요청_평가_문항 1-2_2번째 묶음.txt')
    expect(promptFileName('1/2학기', ['탈출: 속도'])).toBe('채점요청_1_2학기_탈출_ 속도.txt')
    expect(promptFileName('평가', ['문항 1', '문항 2'])).toBe('채점요청_평가_여러 문항.txt')
  })
})

describe('학생 자료(공동 데이터·실험 결과)', () => {
  it('공동 데이터 표를 한 줄에 한 행으로, 상태는 한국어로 쓴다', () => {
    const table = {
      columns: [{ key: 'row_id', header: 'row_id' }, { key: 'team', header: 'team' }, { key: 'L', header: '길이 (cm) [L]' }, { key: 'status', header: 'status' }],
      rows: [{ row_id: 'T1-01', team: 1, L: 20, status: 'valid' }, { row_id: 'T1-02', team: 1, L: null, status: 'excluded' }]
    }
    expect(dataTableText(table)).toBe('행 | 모둠 | 길이 (cm) [L] | 상태\nT1-01 | 1 | 20 | 유효\nT1-02 | 1 |  | 분석 제외(교사 지정)')
    expect(dataTableText({ columns: table.columns, rows: [{ ...table.rows[0], L: 0.61048197552 }] }, { L: 3 })).toContain('| 0.610 |')
    expect(dataTableText({ columns: table.columns, rows: [] })).toContain('없습니다')
  })

  it('자료를 넣으면 안내·자료 블록·답안의 자료 꼬리표가 들어가고, 없으면 예전과 같다', () => {
    const q = { label: '문항 1', questionText: '분석하시오', max: 5, rubric: normalizeRubric(null), answers: [{ code: 'S01-abcdef', text: '답', source: '공동 데이터 1반 3모둠' }] }
    const withData = buildPrompt([q], '', [{ title: '공동 데이터 1반', text: '행 | 모둠' }])
    expect(withData).toContain('[학생 자료: 공동 데이터 1반]\n행 | 모둠')
    expect(withData).toContain('<답안 번호="S01-abcdef" 자료="공동 데이터 1반 3모둠">')
    expect(withData).toContain('다른 모둠의 값과 비교하지 마세요')
    const plain = buildPrompt([{ ...q, answers: [{ code: 'S01-abcdef', text: '답' }] }])
    expect(plain).not.toMatch(/학생 자료|자료=/)
  })
})

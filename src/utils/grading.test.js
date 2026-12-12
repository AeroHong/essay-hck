import { describe, it, expect } from 'vitest'
import { extraDeduction, finalTotal, finishRubrics, gradeReason, gradeReasons, isFilledRubric, isBlankAnswer, isGradingEnabled, gradableSections, nextGrade, normalizeRubric, totalOfScores, validChecks } from './grading.js'

describe('채점 사용 여부', () => {
  it('gradingEnabled가 있으면 그 값, 없으면 예전 규칙(서술형 평가-문항만)', () => {
    expect(isGradingEnabled({ responseType: 'essay_calculator' })).toBe(true)
    expect(isGradingEnabled({ responseType: 'structured' })).toBe(false)
    expect(isGradingEnabled({ responseType: 'structured', gradingEnabled: true })).toBe(true)
    expect(isGradingEnabled({ responseType: 'essay_calculator', gradingEnabled: false })).toBe(false)
  })

  it('지문 논술(한 칸)과 배정 없음은 채점 안 함', () => {
    expect(isGradingEnabled({ responseType: 'essay', gradingEnabled: true })).toBe(false)
    expect(isGradingEnabled(null)).toBe(false)
  })

  it('점수 칸: 글 섹션 전부 + 자동 섹션은 배점이 있을 때만', () => {
    const t = { sections: [
      { id: 'a', type: 'text' }, { id: 'd', type: 'dataset' }, { id: 'e', type: 'experiment', maxScore: 5 }
    ] }
    expect(gradableSections(t).map(s => s.id)).toEqual(['a', 'e'])
  })
})

describe('채점 단축키(nextGrade)', () => {
  const none = { score: null, checks: [] }
  const criteria = normalizeRubric({ mode: 'criteria', criteria: [{ id: 'a', text: '식', points: 0.1 }, { id: 'b', text: '값', points: 0.2 }] })
  const levels = normalizeRubric({ mode: 'levels', levels: [{ id: 'x', text: '완벽', points: 5 }, { id: 'y', text: '일부', points: 2 }] })
  const num = normalizeRubric(undefined)

  it('만점·0점은 한 번 더 누르면 지운다', () => {
    const full = nextGrade(num, 3, none, 'full')
    expect(full).toEqual({ score: 3, checks: [] })
    expect(nextGrade(num, 3, full, 'full')).toEqual(none)
    const zero = nextGrade(num, 3, none, 'zero')
    expect(zero.score).toBe(0)
    expect(nextGrade(num, 3, zero, 'zero')).toEqual(none)
    expect(nextGrade(num, 0, none, 'full')).toBe(null)
  })

  it('기준별 체크는 더하고, 마지막 체크를 빼면 0점이 아니라 미채점', () => {
    const one = nextGrade(criteria, 0.3, none, 1)
    expect(one).toEqual({ score: 0.1, checks: ['a'] })
    const two = nextGrade(criteria, 0.3, one, 2)
    expect(two).toEqual({ score: 0.3, checks: ['a', 'b'] })
    expect(nextGrade(criteria, 0.3, one, 1)).toEqual(none)
    expect(nextGrade(criteria, 0.3, none, 'full').checks).toEqual(['a', 'b'])
    expect(nextGrade(criteria, 0.3, none, 3)).toBe(null)
    // 기준의 합이 배점을 넘으면 배점까지만
    expect(nextGrade(criteria, 0.2, one, 2).score).toBe(0.2)
  })

  it('다른 화면에서 점수만 고치면 예전 체크는 버린다', () => {
    expect(validChecks(criteria, 0.3, { score: 0.3, checks: ['a'] })).toEqual([])
    expect(nextGrade(criteria, 0.3, { score: 0.3, checks: ['a'] }, 1)).toEqual({ score: 0.1, checks: ['a'] })
  })

  it('단계는 하나를 고르고, 직접 입력은 숫자가 그대로 점수(배점 초과는 무시)', () => {
    expect(nextGrade(levels, 5, none, 2).score).toBe(2)
    expect(nextGrade(levels, 5, { score: 2, checks: [] }, 1).score).toBe(5)
    expect(nextGrade(num, 3, none, 2).score).toBe(2)
    expect(nextGrade(num, 3, none, 4)).toBe(null)
    expect(nextGrade(normalizeRubric({ mode: 'ox' }), 3, none, 1)).toBe(null)
  })

  it('총점은 채점한 문항만 더하고, 하나도 없으면 null', () => {
    expect(totalOfScores([null, undefined])).toBe(null)
    expect(totalOfScores([0, null])).toBe(0)
    expect(totalOfScores([0.1, 0.2, null])).toBe(0.3)
  })
})

describe('답 없음', () => {
  it('빈 껍데기·빈 표는 답 없음, 글·그림·그림 위 표시는 답으로 본다', () => {
    const sec = { id: 'a' }
    for (const blank of [undefined, { text: '' }, { text: '<p><br></p>' }, { text: '<p>\u200b&nbsp;</p>' }, { text: '<table><tr><td>제목</td></tr></table>', cellRows: [{ c: ['', ' '] }] }]) {
      expect(isBlankAnswer(sec, blank)).toBe(true)
    }
    for (const filled of [{ text: '<p>0</p>' }, { text: '<img src="x">' }, { text: '', ink: [{ id: '1' }] }, { text: '제목', cellRows: [{ c: ['3'] }] }]) {
      expect(isBlankAnswer(sec, filled)).toBe(false)
    }
    expect(isBlankAnswer({ id: 'a', type: 'experiment' }, undefined)).toBe(false)
  })
})

describe('문항 편집 화면의 기준 저장', () => {
  it('적은 것만, 남아 있는 문항 것만 저장한다', () => {
    const out = finishRubrics({
      a: { mode: 'criteria', criteria: [{ id: '1', text: ' 식 ', points: '1.5' }, { id: '2', text: ' ', points: '3' }] },
      b: { mode: 'num', aiNote: ' 첫 줄\n둘째 줄 ' },
      c: { mode: 'num', aiNote: ' ' },
      gone: { mode: 'ox' }
    }, [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }])
    expect(out).toEqual({
      a: { mode: 'criteria', criteria: [{ id: '1', text: '식', points: 1.5 }], deductions: [], levels: [], aiNote: '' },
      b: { mode: 'num', criteria: [], deductions: [], levels: [], aiNote: '첫 줄\n둘째 줄' }
    })
  })
})

describe('감점 방식', () => {
  const r = normalizeRubric({ mode: 'deductions', deductions: [{ id: 'u', text: '단위', points: 0.5 }, { id: 'd', text: '자릿수', points: 0.5 }, { id: 'f', text: '식', points: 3 }] })
  const run = (actions, max = 5, start = { score: null, checks: [] }) => actions.reduce((g, a) => nextGrade(r, max, g, a) || g, start)

  it('만점에서 고른 감점을 빼고, 다시 누르면 되돌린다', () => {
    expect(run([1])).toEqual({ score: 4.5, checks: ['u'] })
    expect(run([1, 2, 3])).toEqual({ score: 1, checks: ['u', 'd', 'f'] })
    expect(run([1, 1])).toEqual({ score: 5, checks: [] })
    expect(run([3, 1, 2], 3)).toEqual({ score: 0, checks: ['f', 'u', 'd'] })
    expect(run([9])).toEqual({ score: null, checks: [] })
    expect(nextGrade(r, 0, { score: null, checks: [] }, 1)).toBeNull()
  })

  it('목록에 없는 감점은 0.5점씩 더 빼고, 항목을 바꿔도 유지한다', () => {
    const g = run([1, 'minus', 'minus'])
    expect(g).toEqual({ score: 3.5, checks: ['u'] })
    expect(validChecks(r, 5, g)).toEqual(['u'])
    expect(extraDeduction(r, 5, g)).toBe(1)
    expect(run([2], 5, g)).toEqual({ score: 3, checks: ['u', 'd'] })
    expect(run(['plus', 'plus', 'plus'], 5, g)).toEqual({ score: 4.5, checks: ['u'] })
    expect(run(['minus'])).toEqual({ score: 4.5, checks: [] })
  })

  it('만점·0점은 그대로 쓰고, 0점 뒤에 항목을 고르면 만점부터 다시 뺀다', () => {
    expect(run(['full'])).toEqual({ score: 5, checks: [] })
    expect(run(['full', 'full'])).toEqual({ score: null, checks: [] })
    expect(run(['zero', 1])).toEqual({ score: 4.5, checks: ['u'] })
    expect(validChecks(r, 5, { score: 5, checks: ['u'] })).toEqual([])
  })

  it('점수 직접 입력도 0.5점씩 움직이고, 맞음/틀림은 움직이지 않는다', () => {
    expect(nextGrade(normalizeRubric(), 5, { score: 3, checks: [] }, 'minus')).toEqual({ score: 2.5, checks: [] })
    expect(nextGrade(normalizeRubric(), 5, { score: 5, checks: [] }, 'plus')).toBeNull()
    expect(nextGrade(normalizeRubric({ mode: 'ox' }), 5, { score: 5, checks: [] }, 'minus')).toBeNull()
  })
})

describe('학생에게 보여 줄 채점 이유', () => {
  const ded = { mode: 'deductions', aiNote: '비밀 모범답안', deductions: [{ id: 'u', text: '단위', points: 0.5 }, { id: 'd', text: '자릿수', points: 0.5 }] }
  const cri = normalizeRubric({ mode: 'criteria', criteria: [{ id: 'a', text: '식', points: 1 }, { id: 'b', text: '값', points: 2 }] })

  it('감점은 고른 것만, 목록에 없는 감점은 따로 보여 준다', () => {
    const r = normalizeRubric(ded)
    expect(gradeReason(r, 5, { score: 4, checks: ['u'] })).toEqual({ mode: 'deductions', items: [{ text: '단위', points: 0.5, on: true }], extra: 0.5 })
    expect(gradeReason(r, 5, { score: 5, checks: [] })).toBeNull()
    expect(gradeReason(r, 5, { score: 0, checks: [] })).toBeNull()
    expect(gradeReason(r, 5, { score: null, checks: [] })).toBeNull()
  })

  it('기준은 충족 여부를 모두, 점수와 맞지 않으면 보여 주지 않는다', () => {
    expect(gradeReason(cri, 3, { score: 1, checks: ['a'] }).items.map(i => i.on)).toEqual([true, false])
    expect(gradeReason(cri, 3, { score: 0, checks: [] }).items.map(i => i.on)).toEqual([false, false])
    expect(gradeReason(cri, 3, { score: 2.5, checks: ['a'] })).toBeNull()
    expect(gradeReason(normalizeRubric(), 3, { score: 2, checks: [] })).toBeNull()
  })

  it('답이 없는 문항은 빼고, 모범답안과 고르지 않은 감점은 새지 않는다', () => {
    const template = { sections: [{ id: 's1', maxScore: 5 }, { id: 's2', maxScore: 3 }] }
    const out = gradeReasons(template, { s1: ded, s2: cri }, { sections: { s1: { text: '답', score: 4.5, scoreChecks: ['u'] }, s2: { text: '', score: 0, scoreChecks: [] } } })
    expect(Object.keys(out)).toEqual(['s1'])
    expect(JSON.stringify(out)).not.toMatch(/비밀|자릿수/)
  })
})

it('기본점수 — 모두 채점한 제출물의 총점이 낮을 때만 올린다', () => {
  const template = { sections: [{ id: 'a', maxScore: 5 }, { id: 'b', maxScore: 5 }, { id: 'c' }] }
  const total = (a, b, status = 'submitted', baseScore = 4) => {
    const r = finalTotal({ baseScore }, template, { status, sections: { a: { score: a }, b: { score: b } } })
    return [r.total, r.raised]
  }
  expect(total(0, 0)).toEqual([4, true])
  expect(total(2, 0)).toEqual([4, true])
  expect(total(4, 0)).toEqual([4, false])
  expect(total(3, 3)).toEqual([6, false])
  expect(total(0, null)).toEqual([0, false])
  expect(total(null, null)).toEqual([null, false])
  expect(total(0, 0, 'draft')).toEqual([0, false])
  expect(total(0, 0, 'submitted', null)).toEqual([0, false])
  expect(total(0, 0, 'submitted', 99)).toEqual([10, true])
})

it('가져올 만한 기준인지 — 항목이나 모범답안이 있거나 맞음/틀림일 때만', () => {
  const item = { id: 'u', text: '단위', points: 0.5 }
  expect([
    undefined, { mode: 'num' }, { mode: 'deductions', deductions: [] }, { mode: 'criteria', deductions: [item] },
    { mode: 'deductions', deductions: [item] }, { mode: 'ox' }, { mode: 'num', aiNote: '답' }
  ].map(isFilledRubric)).toEqual([false, false, false, false, true, true, true])
})

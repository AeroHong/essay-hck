import { describe, it, expect } from 'vitest'
import { finishRubrics, isBlankAnswer, isGradingEnabled, gradableSections, nextGrade, normalizeRubric, totalOfScores, validChecks } from './grading.js'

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
      a: { mode: 'criteria', criteria: [{ id: '1', text: '식', points: 1.5 }], levels: [], aiNote: '' },
      b: { mode: 'num', criteria: [], levels: [], aiNote: '첫 줄\n둘째 줄' }
    })
  })
})

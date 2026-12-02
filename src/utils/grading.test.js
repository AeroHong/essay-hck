import { describe, it, expect } from 'vitest'
import { isGradingEnabled, gradableSections } from './grading.js'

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

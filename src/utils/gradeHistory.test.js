// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { findUndoIndex, loadGradeHistory, storeGradeHistory } from './gradeHistory.js'

const g = (score, checks = []) => ({ score, checks })
const history = [
  { subId: 'a', secId: 's', before: g(null), after: g(2) },
  { subId: 'a', secId: 's', before: g(2), after: g(1, ['c']) },
  { subId: 'b', secId: 's', before: g(null), after: g(3) }
]

describe('되돌리기 기록', () => {
  it('보고 있는 학생·문항의 최근 기록만 찾는다', () => {
    expect(findUndoIndex(history, 'a', 's', g(1, ['c']))).toBe(1)
    expect(findUndoIndex(history, 'a', 'other', g(1, ['c']))).toBe(-1)
    expect(findUndoIndex(history.slice(0, 1), 'a', 's', g(2))).toBe(0)
  })

  it('다른 곳에서 점수를 고쳤으면 쓰지 않는다', () => {
    expect(findUndoIndex(history, 'a', 's', g(1))).toBe(-1)
    expect(findUndoIndex(history, 'b', 's', g(null))).toBe(-1)
  })

  it('배정마다 따로 보관하고 최근 500개만 남긴다', () => {
    storeGradeHistory('x', Array.from({ length: 501 }, (_, i) => ({ subId: String(i) })))
    expect(loadGradeHistory('x')).toHaveLength(500)
    expect(loadGradeHistory('x')[0].subId).toBe('1')
    expect(loadGradeHistory('y')).toEqual([])
  })
})

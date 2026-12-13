import { describe, it, expect } from 'vitest'
import { snapshotScores, snapshotStats, clearPatch, restorePatch, compareRounds, correlation, DELETE } from './gradingRounds.js'

const tpl = { sections: [{ id: 's1', heading: '1', maxScore: 5 }, { id: 's2', heading: '2', maxScore: 5 }, { id: 'auto', type: 'experiment' }] }
const subs = [
  { id: 'x', studentName: '20101 가', studentEmail: 'A@s.kr', totalScore: 7, gradeReasons: { s1: '단위' }, sections: { s1: { text: 'a', score: 3, scoreChecks: ['u'] }, s2: { score: 4 } } },
  { id: 'y', studentName: '20102 나', studentEmail: 'b@s.kr', sections: { s1: { text: 'b' } } }
]

describe('채점 회차', () => {
  const snap = snapshotScores(subs, tpl)
  it('채점한 문항만 보관하고, 채점 안 한 학생도 넣는다', () => {
    expect(snap.x).toEqual({ name: '20101 가', email: 'a@s.kr', sections: { s1: { score: 3, checks: ['u'] }, s2: { score: 4, checks: null } }, totalScore: 7, reasons: { s1: '단위' } })
    expect(snap.y).toEqual({ name: '20102 나', email: 'b@s.kr', sections: {}, totalScore: null, reasons: null })
    expect(snapshotStats(snap, { baseScore: 0 }, tpl)).toEqual({ graded: 1, average: 7 })
  })
  it('빈 상태로 시작 — 채점 문항 점수·기준·이유·총점을 지우고, 고르면 비공개', () => {
    const p = clearPatch(tpl, true)
    expect(p['sections.s1.score']).toBe(DELETE)
    expect(p['sections.s2.scoreChecks']).toBe(DELETE)
    expect(p['sections.auto.score']).toBeUndefined()
    expect(p.totalScore).toBe(DELETE)
    expect(p.gradeReasons).toBe(DELETE)
    expect(p.scoreReleased).toBe(false)
    expect(clearPatch(tpl, false).scoreReleased).toBeUndefined()
  })
  it('되돌리기 — 보관본 값으로, 없는 문항은 비움', () => {
    expect(restorePatch(snap.x, tpl)).toEqual({ 'sections.s1.score': 3, 'sections.s1.scoreChecks': ['u'], 'sections.s2.score': 4, 'sections.s2.scoreChecks': DELETE, totalScore: 7, gradeReasons: { s1: '단위' } })
    expect(restorePatch(snap.y, tpl).totalScore).toBe(DELETE)
  })
  it('비교 — 차이가 큰 순, 상관계수', () => {
    const second = { x: { name: '20101 가', sections: { s1: { score: 1 }, s2: { score: 2 } } }, y: { name: '20102 나', sections: { s1: { score: 5 }, s2: { score: 5 } } } }
    const rows = compareRounds(snap, second, { baseScore: 0 }, tpl)
    expect(rows.map(r => [r.id, r.a, r.b, r.diff])).toEqual([['x', 7, 3, -4], ['y', null, 10, null]])
    expect(rows[0].sections).toEqual([{ id: 's1', heading: '1', a: 3, b: 1 }, { id: 's2', heading: '2', a: 4, b: 2 }])
    expect(correlation([{ a: 1, b: 2 }, { a: 2, b: 4 }, { a: 3, b: 6 }])).toBe(1)
    expect(correlation(rows)).toBeNull()
  })
})

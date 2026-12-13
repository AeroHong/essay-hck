import { describe, it, expect } from 'vitest'
import { assignmentsOfClass, membersFromStudents, rosterFromClasses } from './classRoster.js'
import { schoolYearOf, termOf } from './schoolYear.js'

describe('반 명단', () => {
  const classes = [
    { courseId: 'cA', members: { 'a@s.kr': { name: '가' } }, rosterLoadedAt: 200 },
    { courseId: 'cB', members: { 'b@s.kr': { name: '나' } }, rosterLoadedAt: 100 },
    { courseId: 'cC', members: {} },
    { courseId: 'cD', members: { 'd@s.kr': { name: '라' } }, archived: true }
  ]
  it('Classroom 학생 목록을 이메일 소문자로', () => {
    expect(membersFromStudents([{ email: 'A@S.kr', name: '가' }, { email: '', name: '빈' }])).toEqual({ 'a@s.kr': { name: '가' } })
  })
  it('배정의 수업마다 반이 있으면 합치고, 하나라도 없거나 비었으면 null', () => {
    expect(rosterFromClasses(classes, ['cA', 'cB'])).toEqual({ roster: { 'a@s.kr': { courseId: 'cA', name: '가' }, 'b@s.kr': { courseId: 'cB', name: '나' } }, loadedAt: 100 })
    expect(rosterFromClasses(classes, ['cA', 'cX'])).toBeNull()
    expect(rosterFromClasses(classes, ['cC'])).toBeNull()
    expect(rosterFromClasses(classes, ['cD'])).toBeNull()
    expect(rosterFromClasses(classes, [])).toBeNull()
  })
  it('반이 들어간 배정', () => {
    const list = [{ id: 1, cs: [{ courseId: 'cA' }] }, { id: 2, cs: [{ courseId: 'cB' }, { courseId: 'cA' }] }, { id: 3, cs: [] }]
    expect(assignmentsOfClass({ courseId: 'cA' }, list, a => a.cs).map(a => a.id)).toEqual([1, 2])
  })
})

describe('학년도·학기', () => {
  it('3월에 새 학년도, 1~2월은 앞 학년도 2학기', () => {
    expect(schoolYearOf(new Date(2027, 1, 10))).toBe(2026)
    expect(schoolYearOf(new Date(2027, 2, 2))).toBe(2027)
    expect(termOf(new Date(2027, 1, 10))).toBe('2학기')
    expect(termOf(new Date(2027, 5, 1))).toBe('1학기')
    expect(termOf(new Date(2026, 11, 14))).toBe('2학기')
  })
})

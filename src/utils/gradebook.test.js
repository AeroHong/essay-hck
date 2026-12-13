import { describe, it, expect } from 'vitest'
import { buildGradebook, gradebookSheet, sortRows, classSummaries, CELL } from './gradebook.js'

const tpl = { sections: [{ id: 's1', maxScore: 5 }, { id: 's2', maxScore: 5 }] }
const sub = (email, s1, s2, status = 'submitted', extra = {}) => ({ studentEmail: email, status, sections: { s1: { score: s1 }, s2: { score: s2 } }, ...extra })

describe('반별 성적표', () => {
  const members = { 'a@s.kr': { name: '20101 가' }, 'b@s.kr': { name: '20102 나' }, 'c@s.kr': { name: '20103 다' } }
  const book = buildGradebook({
    members,
    columns: [
      { assignment: { id: 'x2', title: '둘째', createdAt: 200, baseScore: 3 }, template: tpl,
        submissions: [sub('a@s.kr', 0, 1), sub('B@s.kr', 4, null)], absentScores: { 'c@s.kr': 2 } },
      { assignment: { id: 'x1', title: '첫째', createdAt: 100 }, template: tpl,
        submissions: [sub('a@s.kr', 5, 4), sub('x@s.kr', 1, 1, 'submitted', { rosterEmail: 'c@s.kr' }), sub('b@s.kr', 1, null, 'draft')], absentScores: {} }
    ]
  })
  it('배정은 만든 순서, 학생은 학번 순', () => {
    expect(book.columns.map(c => c.id)).toEqual(['x1', 'x2'])
    expect(book.rows.map(r => r.studentNo)).toEqual(['20101', '20102', '20103'])
  })
  it('다 채점한 답안은 기본점수 반영, 덜 채점·미제출·미참여 구분, 명단 이메일로 연결한 답안 포함', () => {
    const [a, b, c] = book.rows
    expect(a.cells).toEqual([{ state: CELL.done, score: 9 }, { state: CELL.done, score: 3 }])
    expect(a.total).toBe(12)
    expect(a.max).toBe(20)
    expect(b.cells.map(x => x.state)).toEqual([CELL.draft, CELL.partial])
    expect(b.total).toBeNull()
    expect(b.pending).toBe(2)
    expect(c.cells).toEqual([{ state: CELL.done, score: 2 }, { state: CELL.absentScored, score: 2 }])
    expect(c.total).toBe(4)
  })
  it('평균은 점수가 있는 칸만', () => {
    expect(book.averages).toEqual([5.5, 2.5])
  })
  it('엑셀 시트', () => {
    const sheet = gradebookSheet(book)
    expect(sheet[0]).toEqual(['학번', '이름', '이메일', '첫째 (10점)', '둘째 (10점)', '합계', '합계 만점(점수 있는 배정)', '백분율(%)', '점수 없는 배정 수'])
    expect(sheet[1]).toEqual(['20101', '가', 'a@s.kr', 9, 3, 12, 20, 60, 0])
    expect(sheet[2]).toEqual(['20102', '나', 'b@s.kr', '미제출', '채점 중', '', 0, '', 2])
    expect(sheet.at(-1)).toEqual(['', '평균', '', 5.5, 2.5, '', '', '', ''])
  })
  it('정렬 — 점수 없는 학생은 늘 맨 아래', () => {
    expect(sortRows(book.rows, 'total', 'desc').map(r => r.name)).toEqual(['가', '다', '나'])
    expect(sortRows(book.rows, 'total', 'asc').map(r => r.name)).toEqual(['다', '가', '나'])
    expect(sortRows(book.rows, 1, 'desc').map(r => r.name)).toEqual(['가', '다', '나'])
    expect(sortRows(book.rows, 'name', 'desc').map(r => r.name)).toEqual(['다', '나', '가'])
  })
})

describe('여러 반 합쳐 보기', () => {
  const members = { 'a@s.kr': { name: '20101 가', className: 'A반', courseId: 'cA' }, 'b@s.kr': { name: '20201 나', className: 'B반', courseId: 'cB' } }
  const book = buildGradebook({
    members,
    columns: [
      { assignment: { id: 'both', title: '공통', createdAt: 1 }, template: tpl, courseIds: ['cA', 'cB'], submissions: [sub('a@s.kr', 5, 5), sub('b@s.kr', 2, 3)], absentScores: {} },
      { assignment: { id: 'onlyA', title: 'A만', createdAt: 2 }, template: tpl, courseIds: ['cA'], submissions: [sub('a@s.kr', 4, 4)], absentScores: {} }
    ]
  })
  it('그 반에 내지 않은 배정은 해당 없음(빈칸·만점에 안 셈), 백분율로 비교', () => {
    const [a, b] = book.rows
    expect(b.cells[1]).toEqual({ state: CELL.na, score: null })
    expect(b.pending).toBe(0)
    expect(a.percent).toBe(90)
    expect(b.percent).toBe(50)
    expect(classSummaries(book.rows)).toEqual([{ className: 'A반', count: 1, avgPercent: 90, pending: 0 }, { className: 'B반', count: 1, avgPercent: 50, pending: 0 }])
    expect(gradebookSheet(book)[0].slice(0, 4)).toEqual(['반', '학번', '이름', '이메일'])
    expect(gradebookSheet(book)[2][5]).toBe('해당 없음')
  })
})

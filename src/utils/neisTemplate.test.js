import { describe, it, expect } from 'vitest'
import { parseNeisRows, classAndNumber, guessColumn, planNeisFill } from './neisTemplate.js'
import { CELL } from './gradebook.js'

const rows = [
  ['과목', '반', '번호', '성명', '[실험] 포물선 운동 분석', '[서논술형] 이상 기체와 열기관'],
  ['과목', '반', '번호', '성명', '만점(10)', '만점(15)'],
  ['과목', '반', '번호', '성명', '점수', '점수'],
  ['역학과 에너지(3)', '1', '24', '임학영', '', ''],
  ['역학과 에너지(3)', '2', '2', '김동운', '', ''],
  ['역학과 에너지(3)', '3', '11', '김태린', '', ''],
  ['역학과 에너지(3)', '4', '8', '박근영', '', '']
]

describe('나이스 양식', () => {
  const neis = parseNeisRows(rows)
  it('머리말·영역·만점·학생을 읽는다', () => {
    expect(neis.headerRows).toBe(3)
    expect(neis.areas).toEqual([{ col: 4, name: '[실험] 포물선 운동 분석', max: 10 }, { col: 5, name: '[서논술형] 이상 기체와 열기관', max: 15 }])
    expect(neis.students[0]).toEqual({ row: 3, subject: '역학과 에너지(3)', classNo: 1, number: 24, name: '임학영' })
    expect(neis.students).toHaveLength(4)
  })
  it('양식이 아니면 알려 준다', () => {
    expect(() => parseNeisRows([['학번', '이름']])).toThrow(/양식/)
  })
  it('학번 → 반·번호', () => {
    expect(classAndNumber('20124')).toEqual({ classNo: 1, number: 24 })
    expect(classAndNumber('21207')).toEqual({ classNo: 12, number: 7 })
    expect(classAndNumber('')).toBeNull()
  })
  it('영역 이름과 비슷한 배정을 고른다', () => {
    const cols = [{ id: 'a', title: '천체 운동과 중력 서술형' }, { id: 'b', title: '열역학 A·B 이상기체와 열기관' }, { id: 'c', title: '포물선 운동 실험' }]
    expect(guessColumn('[서논술형] 이상 기체와 열기관', cols).id).toBe('b')
    expect(guessColumn('[실험] 포물선 운동 분석', cols).id).toBe('c')
    expect(guessColumn('[실험] 단진자', cols)).toBeNull()
  })
  it('학번과 이름이 모두 맞는 학생만, 점수 있는 칸만 채우고 환산·만점 초과를 알린다', () => {
    const book = {
      columns: [{ id: 'x', title: '포물선', max: 20 }, { id: 'y', title: '열기관', max: 15 }],
      rows: [
        { studentNo: '20124', name: '임학영', cells: [{ state: CELL.done, score: 15 }, { state: CELL.done, score: 16 }] },
        { studentNo: '20202', name: '김동운', cells: [{ state: CELL.absentScored, score: 4 }, { state: CELL.partial, score: 3 }] },
        { studentNo: '20311', name: '김태연', cells: [{ state: CELL.done, score: 1 }, { state: CELL.done, score: 1 }] }
      ]
    }
    const plan = planNeisFill(neis, book, { 4: { columnId: 'x', scale: true }, 5: { columnId: 'y', scale: false } })
    expect(plan.writes).toEqual([{ row: 3, col: 4, value: '7.5' }, { row: 3, col: 5, value: '16' }, { row: 4, col: 4, value: '2' }])
    expect(plan.over).toEqual([{ name: '임학영', area: '[서논술형] 이상 기체와 열기관', score: 16, max: 15 }])
    expect(plan.blanks).toEqual([{ name: '김동운', area: '[서논술형] 이상 기체와 열기관', reason: '채점 중' }])
    expect(plan.unmatched.map(u => u.reason)).toEqual(['이름이 다름(반 명단: 김태연)', '반 명단에 없음'])
  })
})

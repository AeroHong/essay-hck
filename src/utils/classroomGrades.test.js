import { describe, it, expect } from 'vitest'
import { planClassroomGrades, SKIP } from './classroomGrades.js'

const template = { sections: [{ id: 'a', maxScore: 5 }, { id: 'b', maxScore: 5 }] }
const assignment = { baseScore: 3 }
const students = [
  { userId: 'u1', email: 'a@s.kr', name: '가' }, { userId: 'u2', email: 'b@s.kr', name: '나' },
  { userId: 'u3', email: 'c@s.kr', name: '다' }, { userId: 'u4', email: 'd@s.kr', name: '라' },
  { userId: 'u5', email: 'e@s.kr', name: '마' }, { userId: 'u6', email: 'f@s.kr', name: '바' }
]
const slots = ['u1', 'u2', 'u3', 'u4', 'u6'].map(u => ({ id: `cs-${u}`, userId: u, draftGrade: u === 'u6' ? 2 : undefined }))
const submissions = [
  { studentEmail: 'a@s.kr', status: 'submitted', totalScore: 7, sections: { a: { score: 4 }, b: { score: 3 } } },
  { studentEmail: 'b@s.kr', status: 'submitted', totalScore: 1, sections: { a: { score: 1 }, b: { score: 0 } } },
  { studentEmail: 'c@s.kr', status: 'submitted', totalScore: 4, sections: { a: { score: 4 } } },
  { studentEmail: 'e@s.kr', status: 'submitted', totalScore: 9, sections: { a: { score: 5 }, b: { score: 4 } } },
  { rosterEmail: 'f@s.kr', studentEmail: 'x@gmail.com', status: 'submitted', totalScore: 2, sections: { a: { score: 1 }, b: { score: 1 } } }
]
const emailOf = s => (s.rosterEmail || s.studentEmail).toLowerCase()

describe('Classroom 점수 정하기', () => {
  const rows = Object.fromEntries(planClassroomGrades({ students, slots, submissions, emailOf, absentScores: { 'd@s.kr': 2 }, assignment, template }).map(r => [r.userId, r]))
  it('다 채점한 학생은 기본점수까지 반영한 총점', () => {
    expect(rows.u1).toMatchObject({ score: 7, slotId: 'cs-u1', skip: null })
    expect(rows.u2).toMatchObject({ score: 3, skip: null })
  })
  it('덜 채점·미참여 점수·제출 칸 없음·같은 점수', () => {
    expect(rows.u3.skip).toBe(SKIP.partial)
    expect(rows.u4).toMatchObject({ score: 2, skip: null })
    expect(rows.u5.skip).toBe(SKIP.noSlot)
    expect(rows.u6).toMatchObject({ score: 3, current: 2, skip: null })
  })
})

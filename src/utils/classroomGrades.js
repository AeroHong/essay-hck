import { finalTotal } from './grading.js'

// ─── Classroom에 보낼 점수 정하기(순수 함수) ───
// Classroom 수업 학생 한 명마다 한 줄: 이 앱의 답안(이메일로 찾음) → 최종 총점(기본점수 반영),
// 답안이 없으면 미참여 점수. 다 채점하지 않은 학생은 보내지 않는다(부분 점수가 확정처럼 보이지 않게).

export const SKIP = {
  partial: '채점이 덜 됨',
  absent: '미참여(점수 없음)',
  noSlot: 'Classroom 제출 칸 없음',
  same: '이미 같은 점수'
}

/**
 * @param {{students: Array<{userId,email,name}>, slots: Array<{id,userId,draftGrade,assignedGrade}>,
 *   submissions: Array<object>, emailOf: (sub)=>string, absentScores: Object<string,number>, assignment: object, template: object}} p
 * @returns {Array<{userId, email, name, score: number|null, slotId: string|null, current: number|null, skip: string|null}>}
 */
export function planClassroomGrades({ students, slots, submissions, emailOf, absentScores = {}, assignment, template }) {
  const subByEmail = new Map(submissions.map(s => [emailOf(s), s]))
  const slotByUser = new Map(slots.map(s => [s.userId, s]))
  return students.map(st => {
    const sub = subByEmail.get(st.email)
    const slot = slotByUser.get(st.userId) || null
    const current = slot ? (slot.draftGrade ?? slot.assignedGrade ?? null) : null
    let score = null
    let skip = null
    if (sub) {
      const final = finalTotal(assignment, template, sub, sub.totalScore ?? null)
      if (final.complete) score = final.total
      else skip = SKIP.partial
    } else if (absentScores[st.email] != null) {
      score = Number(absentScores[st.email])
    } else {
      skip = SKIP.absent
    }
    if (!skip && !slot) skip = SKIP.noSlot
    if (!skip && current === score) skip = SKIP.same
    return { userId: st.userId, email: st.email, name: st.name || sub?.studentName || st.email, score, slotId: slot?.id || null, current, skip }
  }).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
}

// 채점 결과 공개 — 점수와 함께 채점 이유(고른 감점·기준)도 보여 줄 수 있다.
// 기준 문서는 교사만 읽을 수 있으므로, 공개하는 순간 그 학생에게 해당하는 이유만 제출물에 옮겨 적고 공개를 취소하면 지운다.
import { gradeReasons, showsGradeReasons } from '../utils/grading.js'
import { releaseScores } from './essay.js'
import { loadRubrics } from './rubrics.js'

/**
 * @param {{assignment:object, template:object|null, submissions:object[], released:boolean}} p
 * @returns {Promise<Array<object|null>>} 제출물 순서대로, 함께 공개한 채점 이유(문항 id → 이유). 이유를 공개하지 않았으면 null
 */
export async function releaseGrades({ assignment, template, submissions, released }) {
  const withReasons = released && template && showsGradeReasons(assignment)
  const rubrics = withReasons ? await loadRubrics(assignment) : {}
  const reasons = submissions.map(sub => (withReasons ? gradeReasons(template, rubrics, sub) : null))
  await releaseScores(submissions.map((sub, i) => ({ id: sub.id, reasons: reasons[i] })), released)
  return reasons
}

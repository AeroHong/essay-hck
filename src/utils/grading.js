import { isAutoSection } from './sectionTypes.js'

// 채점 사용 여부 — 예전에는 응답 유형이 '서술형 평가-문항'(essay_calculator)일 때만 채점했다.
// 이제는 배정의 gradingEnabled로 정하고(보고서도 채점 가능), 이 값이 없는 예전 배정은 예전 규칙을 따른다.
// 채점은 섹션(문항)마다 배점으로 하므로 양식을 쓰는 응답 유형(structured·essay_calculator)에서만 켤 수 있다.

export function usesSectionsType(responseType) {
  return responseType === 'structured' || responseType === 'essay_calculator'
}

export function isGradingEnabled(assignment) {
  if (!assignment || !usesSectionsType(assignment.responseType)) return false
  if (typeof assignment.gradingEnabled === 'boolean') return assignment.gradingEnabled
  return assignment.responseType === 'essay_calculator'
}

/** 점수를 매기는 섹션 — 글을 쓰는 섹션 전부 + 자동 섹션(공동 데이터·실험 결과)은 배점을 정했을 때만 */
export function gradableSections(template) {
  return (template?.sections || []).filter(s => !isAutoSection(s) || Number(s.maxScore) > 0)
}

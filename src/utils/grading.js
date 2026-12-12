import { isEmptyHtml } from './sanitizeHtml.js'
import { sectionHasAnswer } from './sketch.js'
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

// ── 채점 기준(services/rubrics.js) — 평가·문항마다 부분점수 주는 방식을 따로 정한다 ──────────
export const RUBRIC_MODES = {
  num: { label: '점수 직접 입력', help: '숫자키가 그대로 점수가 됩니다. 0.5점 단위는 칸에 직접 쓰세요.' },
  ox: { label: '맞음 / 틀림', help: '만점 아니면 0점만 줍니다.' },
  criteria: { label: '기준별 체크 (더하기)', help: '해당하는 기준을 모두 고르면 점수를 더합니다.' },
  levels: { label: '단계에서 고르기', help: '미리 정한 단계 중 하나를 고릅니다.' }
}

const cleanItems = items => (Array.isArray(items) ? items : [])
  .map(it => ({ id: String(it?.id || ''), text: String(it?.text || ''), points: Number(it?.points) || 0 }))
  .filter(it => it.id)

export function normalizeRubric(raw) {
  return {
    mode: RUBRIC_MODES[raw?.mode] ? raw.mode : 'num',
    criteria: cleanItems(raw?.criteria),
    levels: cleanItems(raw?.levels),
    aiNote: String(raw?.aiNote || '') // AI에게 함께 보낼 모범답안·안내(utils/aiGrading.js)
  }
}

/** 입력 중인 기준 줄 → 저장할 줄. 빈 줄은 버리고 점수는 숫자로 */
export function finishRubricRows(rows) {
  return (rows || []).filter(r => r.text.trim()).map(r => ({ id: r.id, text: r.text.trim(), points: Math.max(0, Number(r.points) || 0) }))
}

/**
 * 문항 편집 화면의 기준 → 저장 형식. 남아 있는 문항만, 실제로 적은 것만 남긴다.
 * @param {Object<string, object>} rubrics 문항 id → 편집 중인 기준
 * @param {Array<{id:string}>} sections 저장할 문항
 */
export function finishRubrics(rubrics, sections) {
  const out = {}
  for (const { id } of sections) {
    const raw = rubrics[id]
    if (!raw) continue
    const rubric = normalizeRubric({ ...raw, criteria: finishRubricRows(raw.criteria), levels: finishRubricRows(raw.levels), aiNote: (raw.aiNote || '').trim() })
    if (rubric.mode !== 'num' || rubric.aiNote || rubric.criteria.length || rubric.levels.length) out[id] = rubric
  }
  return out
}

// 0.1 같은 소수 배점을 더할 때 0.30000000000000004가 되지 않게
const round = n => Math.round(n * 100) / 100
const clampScore = (n, max) => round(Math.max(0, max > 0 ? Math.min(max, n) : n))
export const sumPoints = items => round((items || []).reduce((sum, it) => sum + (Number(it.points) || 0), 0))

export function scoreOfChecks(rubric, max, checks) {
  return clampScore(sumPoints(rubric.criteria.filter(c => checks.includes(c.id))), max)
}

/**
 * 저장된 채점에서 지금도 유효한 체크 목록. 재생 화면에서 점수만 따로 고쳤거나 기준이 바뀌어 합이 맞지 않으면
 * 체크는 버린다(점수가 우선).
 */
export function validChecks(rubric, max, grade) {
  const checks = (grade?.checks || []).filter(id => rubric.criteria.some(c => c.id === id))
  return checks.length && scoreOfChecks(rubric, max, checks) === grade.score ? checks : []
}

const ungraded = () => ({ score: null, checks: [] })

/**
 * 단축키·버튼 하나를 눌렀을 때의 다음 채점 상태. 같은 것을 한 번 더 누르면 지운다(미채점).
 * @param {object} rubric normalizeRubric 결과
 * @param {number} max 배점(0이면 배점 없음)
 * @param {{score:number|null, checks?:string[]}} grade 지금 채점
 * @param {'full'|'zero'|number} action 숫자는 누른 숫자키(1~9)
 * @returns {{score:number|null, checks:string[]}|null} 할 일이 없으면 null
 */
export function nextGrade(rubric, max, grade, action) {
  const toggle = (score, checks = []) => (grade?.score === score ? ungraded() : { score, checks })
  if (action === 'full') {
    if (!(max > 0)) return null
    const all = rubric.criteria.map(c => c.id)
    return toggle(max, rubric.mode === 'criteria' && scoreOfChecks(rubric, max, all) === max ? all : [])
  }
  if (action === 'zero') return toggle(0)
  if (rubric.mode === 'levels') {
    const level = rubric.levels[action - 1]
    return level ? toggle(clampScore(level.points, max)) : null
  }
  if (rubric.mode === 'criteria') {
    const item = rubric.criteria[action - 1]
    if (!item) return null
    const now = validChecks(rubric, max, grade)
    const checks = now.includes(item.id) ? now.filter(id => id !== item.id) : [...now, item.id]
    return checks.length ? { score: scoreOfChecks(rubric, max, checks), checks } : ungraded()
  }
  if (rubric.mode === 'num') return max > 0 && action > max ? null : toggle(action)
  return null
}

/** 문항별 점수 합. 하나도 채점하지 않았으면 null(대시보드에 '채점 전'으로 보이게). */
export function totalOfScores(scores) {
  const given = scores.filter(v => v != null)
  return given.length ? round(given.reduce((sum, v) => sum + Number(v), 0)) : null
}

/** 학생이 이 문항에 아무것도 답하지 않았는지. 자동으로 채워지는 문항은 학생이 쓰는 칸이 아니라서 세지 않는다. */
export function isBlankAnswer(section, answer) {
  if (isAutoSection(section)) return false
  const html = (answer?.text || '').replace(/[\u200b\ufeff]/g, '')
  return !sectionHasAnswer(answer, isEmptyHtml(html) ? '' : html)
}

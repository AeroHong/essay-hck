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
  deductions: { label: '감점 (만점에서 빼기)', help: '만점에서 시작해 해당하는 감점을 모두 고릅니다. 목록에 없는 감점은 − 키로 0.5점씩 뺍니다.' },
  levels: { label: '단계에서 고르기', help: '미리 정한 단계 중 하나를 고릅니다.' }
}
/** 항목 목록을 쓰는 방식 — 목록은 rubric[mode]에 있다 */
export const hasRubricItems = mode => mode === 'criteria' || mode === 'deductions' || mode === 'levels'
/** 여러 항목을 체크하는 방식(더하기·빼기) */
export const isCheckMode = mode => mode === 'criteria' || mode === 'deductions'
export const SCORE_STEP = 0.5

const cleanItems = items => (Array.isArray(items) ? items : [])
  .map(it => ({ id: String(it?.id || ''), text: String(it?.text || ''), points: Number(it?.points) || 0 }))
  .filter(it => it.id)

export function normalizeRubric(raw) {
  return {
    mode: RUBRIC_MODES[raw?.mode] ? raw.mode : 'num',
    criteria: cleanItems(raw?.criteria),
    deductions: cleanItems(raw?.deductions),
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
    const rubric = normalizeRubric({ ...raw, criteria: finishRubricRows(raw.criteria), deductions: finishRubricRows(raw.deductions), levels: finishRubricRows(raw.levels), aiNote: (raw.aiNote || '').trim() })
    if (rubric.mode !== 'num' || rubric.aiNote || rubric.criteria.length || rubric.deductions.length || rubric.levels.length) out[id] = rubric
  }
  return out
}

// 0.1 같은 소수 배점을 더할 때 0.30000000000000004가 되지 않게
const round = n => Math.round(n * 100) / 100
const clampScore = (n, max) => round(Math.max(0, max > 0 ? Math.min(max, n) : n))
export const sumPoints = items => round((items || []).reduce((sum, it) => sum + (Number(it.points) || 0), 0))

export function scoreOfChecks(rubric, max, checks) {
  if (rubric.mode === 'deductions') return clampScore(max - sumPoints(rubric.deductions.filter(c => checks.includes(c.id))), max)
  return clampScore(sumPoints(rubric.criteria.filter(c => checks.includes(c.id))), max)
}

/**
 * 저장된 채점에서 지금도 유효한 체크 목록. 재생 화면에서 점수만 따로 고쳤거나 기준이 바뀌어 합이 맞지 않으면
 * 체크는 버린다(점수가 우선). 감점 방식은 목록에 없는 감점을 더 뺄 수 있어서, 점수가 체크한 것보다 낮은 것은 괜찮다.
 */
export function validChecks(rubric, max, grade) {
  if (grade?.score == null || !isCheckMode(rubric.mode)) return []
  const checks = (grade.checks || []).filter(id => rubric[rubric.mode].some(c => c.id === id))
  if (!checks.length) return []
  const expected = scoreOfChecks(rubric, max, checks)
  return expected === grade.score || (rubric.mode === 'deductions' && grade.score < expected) ? checks : []
}

/** 감점 방식에서 목록에 없이 더 뺀 점수. 체크 없는 0점은 감점을 쌓은 것이 아니라 '0점'으로 본다. */
export function extraDeduction(rubric, max, grade) {
  if (rubric.mode !== 'deductions' || grade?.score == null) return 0
  const checks = validChecks(rubric, max, grade)
  if (!checks.length && grade.score === 0) return 0
  return round(Math.max(0, scoreOfChecks(rubric, max, checks) - grade.score))
}

const ungraded = () => ({ score: null, checks: [] })

/**
 * 단축키·버튼 하나를 눌렀을 때의 다음 채점 상태. 같은 것을 한 번 더 누르면 지운다(미채점).
 * @param {object} rubric normalizeRubric 결과
 * @param {number} max 배점(0이면 배점 없음)
 * @param {{score:number|null, checks?:string[]}} grade 지금 채점
 * @param {'full'|'zero'|'minus'|'plus'|number} action 숫자는 누른 숫자키(1~9), minus·plus는 0.5점씩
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
  if (action === 'minus' || action === 'plus') {
    if (!(max > 0) || (rubric.mode !== 'num' && rubric.mode !== 'deductions')) return null
    const now = validChecks(rubric, max, grade)
    const top = rubric.mode === 'deductions' ? scoreOfChecks(rubric, max, now) : max // 체크한 감점보다 위로는 못 올린다
    const from = grade?.score ?? (action === 'minus' ? max : 0)
    const score = round(Math.min(top, Math.max(0, from + (action === 'minus' ? -SCORE_STEP : SCORE_STEP))))
    return score === grade?.score ? null : { score, checks: now }
  }
  if (rubric.mode === 'deductions') {
    const item = rubric.deductions[action - 1]
    if (!item || !(max > 0)) return null
    const now = validChecks(rubric, max, grade)
    const extra = extraDeduction(rubric, max, grade)
    const checks = now.includes(item.id) ? now.filter(id => id !== item.id) : [...now, item.id]
    return { score: clampScore(scoreOfChecks(rubric, max, checks) - extra, max), checks }
  }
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

// ── 기본점수(assignment.baseScore) ─────────────────────────────────────────
// 제출한 학생의 총점이 기본점수보다 낮으면 기본점수로 올린다(백지도 같다). 저장된 문항 점수와 totalScore는 그대로 두고
// 총점을 보여 주는 곳에서만 적용해서, 값을 바꾸거나 없애도 원래 점수가 남는다.
export const baseScoreOf = assignment => Math.max(0, Number(assignment?.baseScore) || 0)
export const maxTotal = template => round(gradableSections(template).reduce((sum, s) => sum + (Number(s.maxScore) || 0), 0))

/**
 * 기본점수까지 반영한 총점. 배점이 있는 문항을 모두 채점한 제출물에만 적용한다 — 채점 도중의 낮은 합계를 올리지 않게.
 * @param {number|null} [raw] 문항 점수 합. 없으면 제출물에서 계산한다
 * @returns {{total:number|null, raw:number|null, raised:boolean, complete:boolean}}
 */
export function finalTotal(assignment, template, submission, raw) {
  const sections = gradableSections(template)
  const scoreOf = s => submission?.sections?.[s.id]?.score
  const sum = raw === undefined ? totalOfScores(sections.map(scoreOf)) : raw
  const scored = sections.filter(s => Number(s.maxScore) > 0)
  const complete = scored.length > 0 && scored.every(s => scoreOf(s) != null)
  const base = Math.min(baseScoreOf(assignment), maxTotal(template))
  const raised = submission?.status === 'submitted' && complete && sum != null && sum < base
  return { total: raised ? base : sum, raw: sum, raised, complete }
}

/** 학생이 이 문항에 아무것도 답하지 않았는지. 자동으로 채워지는 문항은 학생이 쓰는 칸이 아니라서 세지 않는다. */
export function isBlankAnswer(section, answer) {
  if (isAutoSection(section)) return false
  const html = (answer?.text || '').replace(/[\u200b\ufeff]/g, '')
  return !sectionHasAnswer(answer, isEmptyHtml(html) ? '' : html)
}

// ── 학생에게 보여 줄 채점 이유 ─────────────────────────────────────────────
/** 점수를 공개할 때 채점 이유도 보여 줄지. 따로 끄지 않았으면 보여 준다. */
export const showsGradeReasons = assignment => assignment?.showGradeReasons !== false

/**
 * 문항 하나의 채점 이유. 고른 항목이 점수와 맞을 때만 만들고, 말할 이유가 없으면 null.
 * 제출물에 저장하므로 undefined를 넣지 않는다.
 * @returns {{mode:string, items:Array<{text:string, points:number, on:boolean}>, extra:number}|null}
 */
export function gradeReason(rubric, max, grade) {
  if (grade?.score == null || !hasRubricItems(rubric.mode)) return null
  const item = (it, on) => ({ text: it.text, points: it.points, on })
  const checks = validChecks(rubric, max, grade)
  if (rubric.mode === 'deductions') {
    const items = rubric.deductions.filter(it => checks.includes(it.id)).map(it => item(it, true))
    const extra = extraDeduction(rubric, max, grade)
    return items.length || extra ? { mode: rubric.mode, items, extra } : null
  }
  if (rubric.mode === 'criteria') {
    if (!rubric.criteria.length || (!checks.length && grade.score !== 0)) return null
    return { mode: rubric.mode, items: rubric.criteria.map(it => item(it, checks.includes(it.id))), extra: 0 }
  }
  const level = rubric.levels.find(it => clampScore(it.points, max) === grade.score)
  return level ? { mode: rubric.mode, items: [item(level, true)], extra: 0 } : null
}

/** 제출물 하나의 문항별 채점 이유. 답을 쓰지 않은 문항은 뺀다. */
export function gradeReasons(template, rubrics, submission) {
  const out = {}
  for (const sec of gradableSections(template)) {
    const answer = submission.sections?.[sec.id]
    if (isBlankAnswer(sec, answer)) continue
    const reason = gradeReason(normalizeRubric(rubrics[sec.id]), Number(sec.maxScore) || 0, { score: answer?.score ?? null, checks: answer?.scoreChecks || [] })
    if (reason) out[sec.id] = reason
  }
  return out
}

/** 채점에 쓸 내용이 있는 기준인지 — 고를 항목이나 모범답안이 있거나, 맞음/틀림으로 정해 둔 것 */
export function isFilledRubric(value) {
  const rubric = normalizeRubric(value)
  return Boolean(rubric.aiNote) || rubric.mode === 'ox' || (hasRubricItems(rubric.mode) && rubric[rubric.mode].length > 0)
}

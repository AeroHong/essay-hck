import { htmlToPlainText } from './richText.js'
import { totalOfScores } from './grading.js'

// ─── 한 학생이 두 계정(개인·학교)으로 쓴 답안 합치기 ─────────────────────────
// 학교 계정(명단에 있는 쪽) 제출물에 문항마다 고른 계정의 답을 넣고, 개인 계정 제출물은 '제외'로 돌린다.
// 학교 계정 제출물에 바꾸기 전 값(mergeBackup)을 남겨 그대로 되돌릴 수 있다. 개인 계정 제출물은 건드리지 않는다.

const TEXT_UNIT = '__text'
const SCORE_FIELDS = ['score', 'scoreChecks']

/** 고를 단위 — 문항이 있는 과제는 문항마다, 한 칸 논술은 답안 하나 */
export function mergeUnits(template, usesSections) {
  if (!usesSections) return [{ id: TEXT_UNIT, label: '답안' }]
  return (template?.sections || [])
    .filter(s => s.type !== 'experiment' && s.type !== 'dataset')
    .map(s => ({ id: s.id, label: [s.groupLabel, s.heading].filter(Boolean).join(' · ') || '응답' }))
}

/** 단위 하나의 답 — 미리 보기 글과 글자 수 */
export function unitAnswer(sub, unitId) {
  const text = unitId === TEXT_UNIT ? sub?.text || '' : sub?.sections?.[unitId]?.text || ''
  const plain = htmlToPlainText(text).replace(/\s+/g, ' ').trim()
  const inked = unitId !== TEXT_UNIT && Boolean(sub?.sections?.[unitId]?.ink?.items?.length)
  return { plain, length: plain.length, inked }
}

/** 기본 선택: 한쪽만 썼으면 쓴 쪽, 둘 다 썼으면 더 긴 쪽(같으면 학교 계정) */
export function defaultPick(school, personal, unitId) {
  const a = unitAnswer(school, unitId)
  const b = unitAnswer(personal, unitId)
  const size = x => x.length + (x.inked ? 1 : 0)
  return size(b) > size(a) ? 'personal' : 'school'
}

function withoutScore(section) {
  const out = { ...(section || {}) }
  for (const k of SCORE_FIELDS) delete out[k]
  return out
}

/**
 * 학교 계정 제출물에 넣을 값. set은 updateDoc에 그대로(점 경로), backup은 되돌릴 때 쓸 원래 값.
 * 개인 계정 답을 고른 문항은 점수를 지운다(답이 바뀌었으니 다시 채점).
 * @param {{units:Array<{id}>, picks:Object<string,'school'|'personal'>, school:object, personal:object, scoreSectionIds:string[], now:string}} p
 * @returns {{set: object, backup: object, changed: number}}
 */
export function buildMerge({ units, picks, school, personal, scoreSectionIds = [], now }) {
  const set = {}
  const backup = { fromSubId: personal.id, fromEmail: personal.studentEmail || '', fromName: personal.studentName || '', at: now, sections: {}, fields: {} }
  const keep = (field, value) => { backup.fields[field] = value ?? null }
  let changed = 0
  const merged = { ...(school.sections || {}) }
  for (const u of units) {
    if (picks[u.id] !== 'personal') continue
    changed += 1
    if (u.id === TEXT_UNIT) {
      for (const f of ['text', 'charCount', 'aiFlags']) { keep(f, school[f]); set[f] = personal[f] ?? null }
    } else {
      backup.sections[u.id] = school.sections?.[u.id] ?? null
      merged[u.id] = withoutScore(personal.sections?.[u.id])
      set[`sections.${u.id}`] = merged[u.id]
    }
  }
  if (Object.keys(backup.sections).length) {
    keep('charCount', school.charCount)
    set.charCount = Object.values(merged).reduce((sum, s) => sum + (Number(s?.charCount) || 0), 0)
    keep('totalScore', school.totalScore)
    set.totalScore = totalOfScores(scoreSectionIds.map(id => merged[id]?.score))
  }
  // 개인 계정으로만 제출했으면 학교 계정도 제출한 것으로
  if (personal.status === 'submitted' && school.status !== 'submitted') {
    keep('status', school.status)
    keep('submittedAt', school.submittedAt)
    set.status = 'submitted'
    set.submittedAt = personal.submittedAt ?? null
  }
  set.mergeBackup = backup
  return { set, backup, changed }
}

/**
 * 되돌릴 값 — set은 그대로 넣고 del은 지울 필드(점 경로). 원래 없던 값(null)은 지운다.
 * @param {object} backup 학교 계정 제출물의 mergeBackup
 */
export function buildUnmerge(backup) {
  const set = {}
  const del = ['mergeBackup']
  for (const [id, value] of Object.entries(backup?.sections || {})) {
    if (value == null) del.push(`sections.${id}`)
    else set[`sections.${id}`] = value
  }
  for (const [field, value] of Object.entries(backup?.fields || {})) {
    if (value == null) del.push(field)
    else set[field] = value
  }
  return { set, del }
}

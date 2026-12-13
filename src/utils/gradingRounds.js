import { gradableSections, finalTotal } from './grading.js'

// ─── 채점 회차(순수 함수) ───
// 배정 하나의 지금 채점(문항 점수·고른 기준·채점 이유·총점)과 그때의 채점 기준을 회차로 보관하고, 새 회차는 빈 상태로
// 다시 채점한다(블라인드 재채점). '지금 점수'가 늘 확정 점수라 대시보드·성적표·나이스·Classroom은 그대로 쓴다.

/**
 * 지금 채점 보관본 — 제출물 id → {name, email, sections: {문항 id: {score, checks}}, totalScore, reasons}
 * 채점한 문항이 하나도 없는 제출물도 넣는다(되돌릴 때 그 학생의 2차 점수를 비우기 위해).
 */
export function snapshotScores(submissions, template) {
  const ids = gradableSections(template).map(s => s.id)
  const out = {}
  for (const sub of submissions) {
    const sections = {}
    for (const id of ids) {
      const a = sub.sections?.[id]
      if (a?.score != null || a?.scoreChecks != null) sections[id] = { score: a.score ?? null, checks: a.scoreChecks ?? null }
    }
    out[sub.id] = {
      name: sub.studentName || '',
      email: (sub.rosterEmail || sub.studentEmail || '').toLowerCase(),
      sections,
      totalScore: sub.totalScore ?? null,
      reasons: sub.gradeReasons || null
    }
  }
  return out
}

/** 보관본에서 채점한 학생 수와 평균 총점(기본점수 반영) */
export function snapshotStats(scores, assignment, template) {
  const totals = Object.values(scores || {}).map(e => totalOf(e, assignment, template)).filter(t => t != null)
  return { graded: totals.length, average: totals.length ? round(totals.reduce((a, b) => a + b, 0) / totals.length) : null }
}

/** 보관본 한 학생의 총점(다 채점했으면 기본점수 반영) — 다 채점하지 않았으면 문항 합, 하나도 없으면 null */
export function totalOf(entry, assignment, template) {
  if (!entry) return null
  const sub = { status: 'submitted', sections: Object.fromEntries(Object.entries(entry.sections || {}).map(([id, v]) => [id, { score: v.score }])) }
  return finalTotal(assignment, template, sub).total
}

/**
 * 빈 상태로 새 회차를 시작할 때 제출물 하나에 쓸 값(deleteField 자리는 DELETE로 표시) — 서비스가 deleteField()로 바꾼다.
 * @param {boolean} hideScores 점수 비공개로 돌리기
 */
export const DELETE = Symbol('delete')
export function clearPatch(template, hideScores) {
  const patch = { totalScore: DELETE, gradeReasons: DELETE, gradedAt: DELETE }
  for (const s of gradableSections(template)) {
    patch[`sections.${s.id}.score`] = DELETE
    patch[`sections.${s.id}.scoreChecks`] = DELETE
  }
  if (hideScores) patch.scoreReleased = false
  return patch
}

/** 보관본 한 학생으로 되돌릴 때 쓸 값 — 보관본에 없는 문항은 비운다 */
export function restorePatch(entry, template) {
  const patch = {}
  for (const s of gradableSections(template)) {
    const v = entry?.sections?.[s.id]
    patch[`sections.${s.id}.score`] = v?.score ?? DELETE
    patch[`sections.${s.id}.scoreChecks`] = v?.checks ?? DELETE
  }
  patch.totalScore = entry?.totalScore ?? DELETE
  patch.gradeReasons = entry?.reasons || DELETE
  return patch
}

/**
 * 두 회차 비교 — a·b는 보관본(scores). 학생마다 두 총점과 차이, 문항별 차이.
 * @returns {Array<{id, name, email, a, b, diff, sections: Array<{id, heading, a, b}>}>} 차이가 큰 순
 */
export function compareRounds(a, b, assignment, template) {
  const secs = gradableSections(template)
  const ids = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])]
  return ids.map(id => {
    const ea = a?.[id]
    const eb = b?.[id]
    const ta = totalOf(ea, assignment, template)
    const tb = totalOf(eb, assignment, template)
    return {
      id,
      name: eb?.name || ea?.name || '',
      email: eb?.email || ea?.email || '',
      a: ta,
      b: tb,
      diff: ta != null && tb != null ? round(tb - ta) : null,
      sections: secs.map(s => ({ id: s.id, heading: s.heading || s.groupLabel || '', a: ea?.sections?.[s.id]?.score ?? null, b: eb?.sections?.[s.id]?.score ?? null }))
    }
  }).sort((x, y) => (Math.abs(y.diff ?? -1) - Math.abs(x.diff ?? -1)) || x.name.localeCompare(y.name, 'ko', { numeric: true }))
}

/** 상관계수(두 회차 총점이 얼마나 같은 순서인지) — 두 회차 모두 점수가 있는 학생이 3명 미만이면 null */
export function correlation(rows) {
  const pairs = rows.filter(r => r.a != null && r.b != null)
  if (pairs.length < 3) return null
  const n = pairs.length
  const ma = pairs.reduce((s, r) => s + r.a, 0) / n
  const mb = pairs.reduce((s, r) => s + r.b, 0) / n
  let num = 0, da = 0, db = 0
  for (const r of pairs) { num += (r.a - ma) * (r.b - mb); da += (r.a - ma) ** 2; db += (r.b - mb) ** 2 }
  return da && db ? round(num / Math.sqrt(da * db)) : null
}

const round = v => Math.round(v * 100) / 100

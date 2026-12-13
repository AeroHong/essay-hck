import { finalTotal, maxTotal } from './grading.js'
import { compareStudentIdentity, resolveStudentIdentity } from './studentIdentity.js'

// ─── 반별 성적표(순수 함수) ───
// 반 명단 학생(행) × 그 반이 들어간 채점 배정(열). 칸 점수는 대시보드·Classroom 점수와 같은 기준이다:
// 다 채점한 답안은 기본점수까지 반영한 총점, 답안이 없으면 미참여 점수, 그 밖에는 점수 없음(이유만 표시).

export const CELL = {
  done: 'done', // 채점 끝
  partial: 'partial', // 제출했지만 채점이 덜 됨
  draft: 'draft', // 제출 안 함(작성 중)
  absentScored: 'absentScored', // 미참여, 미참여 점수 있음
  absent: 'absent', // 미참여
  na: 'na' // 이 학생 반에 내지 않은 배정(여러 반 합쳐 볼 때)
}
export const CELL_LABEL = { partial: '채점 중', draft: '미제출', absent: '미참여', na: '해당 없음' }
const hasScore = c => c.state === CELL.done || c.state === CELL.absentScored

const emailOf = sub => (sub.rosterEmail || sub.studentEmail || '').toLowerCase()
const toMillis = t => (typeof t === 'number' ? t : t?.toMillis?.() || 0)

/**
 * @param {{members: Object<string,{name, className?, courseId?}>, columns: Array<{assignment, template, submissions, absentScores, courseIds?}>}} p
 *   submissions는 제외한 학생을 뺀 목록. 여러 반을 합쳐 볼 때는 학생의 courseId가 배정의 courseIds에 없으면 '해당 없음'
 * @returns {{columns: Array<{id, title, max, closed, at}>, rows: Array<{email, studentNo, name, cells: Array<{state, score}>, total, max, pending}>,
 *   averages: Array<number|null>}}
 */
export function buildGradebook({ members, columns }) {
  const cols = [...columns].sort((a, b) => toMillis(a.assignment.createdAt) - toMillis(b.assignment.createdAt))
  const byEmail = cols.map(c => new Map(c.submissions.map(s => [emailOf(s), s])))
  const rows = Object.entries(members || {}).map(([email, m]) => {
    const cells = cols.map((c, i) => (m.courseId && c.courseIds && !c.courseIds.includes(m.courseId)
      ? { state: CELL.na, score: null }
      : cellOf(c, byEmail[i].get(email), email)))
    const scored = cells.map((cell, i) => ({ cell, max: maxTotal(cols[i].template) })).filter(x => x.cell.score != null && hasScore(x.cell))
    const total = scored.length ? round(scored.reduce((sum, x) => sum + x.cell.score, 0)) : null
    const max = round(scored.reduce((sum, x) => sum + x.max, 0))
    return {
      email,
      ...resolveStudentIdentity(m.name || email),
      className: m.className || '',
      cells,
      total,
      max,
      percent: total != null && max > 0 ? round(total / max * 100, 1) : null,
      pending: cells.filter(c => !hasScore(c) && c.state !== CELL.na).length
    }
  }).sort(compareStudentIdentity)
  const averages = cols.map((_, i) => {
    const vals = rows.map(r => r.cells[i]).filter(hasScore).map(c => c.score)
    return vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
  })
  return {
    columns: cols.map(c => ({ id: c.assignment.id, title: c.assignment.title || '(제목 없음)', max: maxTotal(c.template), closed: c.assignment.status === 'closed', at: toMillis(c.assignment.createdAt) })),
    rows,
    averages
  }
}

function cellOf({ assignment, template, absentScores }, sub, email) {
  if (sub) {
    // 저장된 totalScore가 없으면 문항 점수로 계산
    const final = finalTotal(assignment, template, sub, sub.totalScore ?? undefined)
    if (final.complete) return { state: CELL.done, score: final.total }
    return { state: sub.status === 'submitted' ? CELL.partial : CELL.draft, score: final.total }
  }
  const absent = absentScores?.[email]
  return absent != null ? { state: CELL.absentScored, score: Number(absent) } : { state: CELL.absent, score: null }
}

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d

/**
 * 정렬 — key: 'studentNo' | 'name' | 'className' | 'total' | 'percent' | 열 번호(number). 점수 없는 칸은 방향과 상관없이 맨 아래.
 * @returns {Array} 새 배열
 */
export function sortRows(rows, key, dir = 'asc') {
  const sign = dir === 'desc' ? -1 : 1
  const valueOf = r => {
    if (typeof key === 'number') return hasScore(r.cells[key]) ? r.cells[key].score : null
    return r[key] ?? null
  }
  return [...rows].sort((a, b) => {
    const va = valueOf(a)
    const vb = valueOf(b)
    const ea = va === null || va === ''
    const eb = vb === null || vb === ''
    if (ea || eb) return ea === eb ? compareStudentIdentity(a, b) : ea ? 1 : -1
    const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'ko', { numeric: true })
    return c ? c * sign : compareStudentIdentity(a, b)
  })
}

/** 반별 요약(여러 반 합쳐 볼 때) — 인원, 평균 백분율, 점수 빈칸 */
export function classSummaries(rows) {
  const by = new Map()
  for (const r of rows) {
    const k = r.className || ''
    if (!by.has(k)) by.set(k, [])
    by.get(k).push(r)
  }
  return [...by.entries()].map(([className, list]) => {
    const pcts = list.map(r => r.percent).filter(v => v != null)
    return { className, count: list.length, avgPercent: pcts.length ? round(pcts.reduce((a, b) => a + b, 0) / pcts.length, 1) : null, pending: list.reduce((n, r) => n + r.pending, 0) }
  }).sort((a, b) => a.className.localeCompare(b.className, 'ko', { numeric: true }))
}

/** 엑셀 시트 한 장 — 숫자 칸은 숫자, 점수 없는 칸은 이유 글자 */
export function gradebookSheet(book, rows = book.rows) {
  const withClass = rows.some(r => r.className)
  const lead = r => (withClass ? [r.className, r.studentNo, r.name, r.email] : [r.studentNo, r.name, r.email])
  const header = [...(withClass ? ['반'] : []), '학번', '이름', '이메일', ...book.columns.map(c => `${c.title} (${c.max}점)`), '합계', '합계 만점(점수 있는 배정)', '백분율(%)', '점수 없는 배정 수']
  const body = rows.map(r => [
    ...lead(r),
    ...r.cells.map(c => (hasScore(c) ? c.score : CELL_LABEL[c.state])),
    r.total ?? '', r.max, r.percent ?? '', r.pending
  ])
  const avg = [...(withClass ? [''] : []), '', '평균', '', ...book.averages.map(a => a ?? ''), '', '', '', '']
  return [header, ...body, avg]
}

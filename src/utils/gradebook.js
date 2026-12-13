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
  absent: 'absent' // 미참여
}
export const CELL_LABEL = { partial: '채점 중', draft: '미제출', absent: '미참여' }

const emailOf = sub => (sub.rosterEmail || sub.studentEmail || '').toLowerCase()
const toMillis = t => (typeof t === 'number' ? t : t?.toMillis?.() || 0)

/**
 * @param {{members: Object<string,{name}>, columns: Array<{assignment, template, submissions, absentScores}>}} p
 *   submissions는 제외한 학생을 뺀 목록
 * @returns {{columns: Array<{id, title, max, closed, at}>, rows: Array<{email, studentNo, name, cells: Array<{state, score}>, total, max, pending}>,
 *   averages: Array<number|null>}}
 */
export function buildGradebook({ members, columns }) {
  const cols = [...columns].sort((a, b) => toMillis(a.assignment.createdAt) - toMillis(b.assignment.createdAt))
  const byEmail = cols.map(c => new Map(c.submissions.map(s => [emailOf(s), s])))
  const rows = Object.entries(members || {}).map(([email, m]) => {
    const cells = cols.map((c, i) => cellOf(c, byEmail[i].get(email), email))
    const scored = cells.map((cell, i) => ({ cell, max: maxTotal(cols[i].template) })).filter(x => x.cell.score != null && (x.cell.state === CELL.done || x.cell.state === CELL.absentScored))
    return {
      email,
      ...resolveStudentIdentity(m.name || email),
      cells,
      total: scored.length ? round(scored.reduce((sum, x) => sum + x.cell.score, 0)) : null,
      max: round(scored.reduce((sum, x) => sum + x.max, 0)),
      pending: cells.filter(c => c.state !== CELL.done && c.state !== CELL.absentScored).length
    }
  }).sort(compareStudentIdentity)
  const averages = cols.map((_, i) => {
    const vals = rows.map(r => r.cells[i]).filter(c => c.state === CELL.done || c.state === CELL.absentScored).map(c => c.score)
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

const round = v => Math.round(v * 100) / 100

/** 엑셀 시트 한 장 — 숫자 칸은 숫자, 점수 없는 칸은 이유 글자 */
export function gradebookSheet(book) {
  const header = ['학번', '이름', '이메일', ...book.columns.map(c => `${c.title} (${c.max}점)`), '합계', '합계 만점(점수 있는 배정)', '점수 없는 배정 수']
  const body = book.rows.map(r => [
    r.studentNo, r.name, r.email,
    ...r.cells.map(c => (c.state === CELL.done || c.state === CELL.absentScored ? c.score : CELL_LABEL[c.state])),
    r.total ?? '', r.max, r.pending
  ])
  const avg = ['', '평균', '', ...book.averages.map(a => a ?? ''), '', '', '']
  return [header, ...body, avg]
}

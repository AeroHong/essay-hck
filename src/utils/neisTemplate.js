import { CELL } from './gradebook.js'

// ─── 나이스 수행평가 파일일괄등록 양식(순수 함수) ───
// 나이스에서 내려받은 양식: 머리말 3줄(1줄 영역 이름, 2줄 '만점(10)', 3줄 '점수'), 열은 과목·반·번호·성명·영역…, 학생마다 한 줄.
// 반별 성적표의 점수를 영역 칸에 채운다. 학생은 학번(예: 20124 → 1반 24번)과 이름이 모두 맞을 때만 채운다.

const text = v => String(v ?? '').trim()
const norm = s => text(s).replace(/\[[^\]]*\]/g, '').replace(/[\s()·・,._\-:]/g, '').toLowerCase()

/**
 * @param {string[][]} rows 시트 전체(글자)
 * @returns {{headerRows: number, areas: Array<{col: number, name: string, max: number|null}>, students: Array<{row: number, subject, classNo: number, number: number, name}>}}
 *   row·col은 0부터. 양식이 아니면 오류를 던진다.
 */
export function parseNeisRows(rows) {
  const head = rows[0] || []
  const cols = { subject: head.findIndex(v => text(v) === '과목'), classNo: head.findIndex(v => text(v) === '반'), number: head.findIndex(v => text(v) === '번호'), name: head.findIndex(v => text(v) === '성명') }
  if (Object.values(cols).some(i => i < 0)) throw new Error('나이스 수행평가 일괄등록 양식이 아닌 것 같아요. 첫 줄에 과목·반·번호·성명이 있어야 합니다.')
  const scoreRow = rows.findIndex((r, i) => i > 0 && i < 6 && r.some(v => text(v) === '점수'))
  const headerRows = scoreRow >= 0 ? scoreRow + 1 : 3
  const firstArea = Math.max(...Object.values(cols)) + 1
  const areas = []
  for (let col = firstArea; col < head.length; col += 1) {
    const name = text(head[col])
    if (!name) continue
    const maxText = rows.slice(1, headerRows).map(r => text(r[col])).find(v => /만점/.test(v)) || ''
    const m = maxText.match(/([\d.]+)/)
    areas.push({ col, name, max: m ? Number(m[1]) : null })
  }
  const students = rows.slice(headerRows).map((r, i) => ({
    row: headerRows + i,
    subject: text(r[cols.subject]),
    classNo: Number(text(r[cols.classNo])),
    number: Number(text(r[cols.number])),
    name: text(r[cols.name])
  })).filter(s => s.name && Number.isFinite(s.classNo) && Number.isFinite(s.number))
  return { headerRows, areas, students }
}

/** 학번 '20124' → {classNo: 1, number: 24}(뒤 네 자리: 반 두 자리 + 번호 두 자리) */
export function classAndNumber(studentNo) {
  const s = text(studentNo)
  if (!/^\d{4,}$/.test(s)) return null
  return { classNo: Number(s.slice(-4, -2)), number: Number(s.slice(-2)) }
}

/** 영역 이름과 가장 비슷한 배정(이름이 겹치는 글자가 가장 많은 것). 비슷한 게 없으면 null */
export function guessColumn(areaName, columns) {
  const a = norm(areaName)
  let best = null
  let bestScore = 0
  for (const c of columns) {
    const t = norm(c.title)
    if (!t || !a) continue
    let score = t === a ? 1000 : (t.includes(a) || a.includes(t) ? 500 : 0)
    // 두 글자 조각이 겹치는 수
    const grams = new Set(Array.from({ length: Math.max(0, a.length - 1) }, (_, i) => a.slice(i, i + 2)))
    for (let i = 0; i < t.length - 1; i += 1) if (grams.has(t.slice(i, i + 2))) score += 1
    if (score > bestScore) { bestScore = score; best = c }
  }
  return bestScore >= 2 ? best : null
}

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d

/**
 * @param {ReturnType<typeof parseNeisRows>} neis
 * @param {{columns, rows}} book buildGradebook 결과(배정 전체)
 * @param {Object<number, {columnId: string, scale: boolean}|null>} mapping 영역 열 → 배정
 * @returns {{writes: Array<{row, col, value: string}>, unmatched: Array<{row, classNo, number, name, reason}>,
 *   blanks: Array<{name, area, reason}>, over: Array<{name, area, score, max}>, filled: number}}
 */
export function planNeisFill(neis, book, mapping) {
  const byKey = new Map()
  for (const r of book.rows) {
    const k = classAndNumber(r.studentNo)
    if (k) byKey.set(`${k.classNo}-${k.number}`, r)
  }
  const colIndex = new Map(book.columns.map((c, i) => [c.id, i]))
  const writes = []
  const unmatched = []
  const blanks = []
  const over = []
  for (const st of neis.students) {
    const r = byKey.get(`${st.classNo}-${st.number}`)
    if (!r) { unmatched.push({ ...st, reason: '반 명단에 없음' }); continue }
    if (r.name.replace(/\s/g, '') !== st.name.replace(/\s/g, '')) { unmatched.push({ ...st, reason: `이름이 다름(반 명단: ${r.name})` }); continue }
    for (const area of neis.areas) {
      const map = mapping[area.col]
      if (!map) continue
      const i = colIndex.get(map.columnId)
      if (i == null) continue
      const cell = r.cells[i]
      if (cell.state !== CELL.done && cell.state !== CELL.absentScored) {
        blanks.push({ name: st.name, area: area.name, reason: { partial: '채점 중', draft: '미제출', absent: '미참여', na: '해당 없음' }[cell.state] })
        continue
      }
      const colMax = book.columns[i].max
      let score = cell.score
      if (map.scale && area.max && colMax) score = round(score / colMax * area.max, 1)
      if (area.max != null && score > area.max) over.push({ name: st.name, area: area.name, score, max: area.max })
      writes.push({ row: st.row, col: area.col, value: String(score) })
    }
  }
  return { writes, unmatched, blanks, over, filled: writes.length }
}

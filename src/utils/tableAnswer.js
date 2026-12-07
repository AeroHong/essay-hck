// 표 입력 응답(type 'table') — 교사가 행·열 제목을 정하고 학생이 칸을 채운다.
//
// 양식 섹션: { type: 'table', table: { corner, columns: [..], rows: [..] } }
// 학생 답:   sections[id] = { cellRows: [{ c: string[] }, ...] (행마다), text: 표 HTML, charCount }
//            Firestore는 배열 안 배열을 못 담아서 행을 객체로 감싼다 — 화면 코드는 gridOf/toCellRows로 2차원 배열을 쓴다.
// text에는 제목까지 넣은 <table>을 같이 저장한다 — 교사 피드백·인쇄·수정 비교·리플레이가
// 서술 답안과 똑같이 HTML로 보여 주므로 화면마다 따로 고칠 필요가 없다.
// 다 썼는지(필수 검사·진행도)는 text가 아니라 cellRows로 본다(제목 글자는 학생 답이 아니므로).

/** 저장된 답 → string[][] */
export const gridOf = answer => (answer?.cellRows || []).map(row => (row?.c || []).map(v => String(v ?? '')))
/** string[][] → 저장 형식 */
export const toCellRows = grid => (grid || []).map(row => ({ c: row.map(v => String(v ?? '')) }))

const clean = s => String(s ?? '').trim()

/** 저장·편집용으로 다듬은 표 설정 — 열이 없으면 '값' 한 칸, 행이 없으면 빈 행 3개 */
export function normalizeTableSpec(spec) {
  const columns = (spec?.columns || []).map(clean).filter(Boolean)
  const rows = (spec?.rows || []).map(clean)
  while (rows.length && !rows[rows.length - 1]) rows.pop()
  return {
    corner: clean(spec?.corner),
    columns: columns.length ? columns : ['값'],
    rows: rows.length ? rows : ['', '', '']
  }
}

/** 편집기 textarea(한 줄에 하나) ↔ 배열 */
export const linesToList = text => String(text || '').split(/\r?\n/)
export const listToLines = list => (list || []).join('\n')

/** 학생 칸을 표 크기에 맞춘다 — 양식을 고쳐 행·열 수가 바뀌어도 쓴 값은 같은 자리에 남긴다 */
export function fitCells(spec, cells) {
  const s = normalizeTableSpec(spec)
  return s.rows.map((_, r) => s.columns.map((_, c) => String(cells?.[r]?.[c] ?? '')))
}

export function filledCount(cells) {
  return (cells || []).reduce((n, row) => n + (row || []).filter(v => clean(v)).length, 0)
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))

/** 제목 행·제목 열이 있는 답안 표 HTML(EssayEditor 표와 같은 et-table 서식) */
export function tableAnswerHtml(spec, cells) {
  const s = normalizeTableSpec(spec)
  const data = fitCells(s, cells)
  const hasRowLabels = s.rows.some(Boolean) || Boolean(s.corner)
  const head = `<tr>${hasRowLabels ? `<td>${esc(s.corner)}</td>` : ''}${s.columns.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`
  const body = data.map((row, r) =>
    `<tr>${hasRowLabels ? `<td>${esc(s.rows[r])}</td>` : ''}${row.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`
  ).join('')
  return `<table class="et-table et-hrow${hasRowLabels ? ' et-hcol' : ''}"><tbody>${head}${body}</tbody></table>`
}

/**
 * 스프레드시트에서 복사한 글(탭·줄바꿈)을 (r, c) 칸부터 채운다. 표 밖으로 넘치는 값은 버린다.
 * @returns {string[][]|null} 붙여넣을 것이 여러 칸이 아니면 null(보통 붙여넣기로 둔다)
 */
export function pasteIntoCells(cells, r, c, text) {
  const lines = String(text || '').replace(/\r/g, '').replace(/\n$/, '').split('\n')
  if (lines.length === 1 && !lines[0].includes('\t')) return null
  const next = cells.map(row => [...row])
  lines.forEach((line, i) => {
    line.split('\t').forEach((v, j) => {
      if (next[r + i] && j + c < next[r + i].length) next[r + i][c + j] = v.trim()
    })
  })
  return next
}

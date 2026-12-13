import { textToRows, STATUS_LABELS } from './dataCollection.js'

// 엑셀/CSV 파일 읽기·쓰기 — exceljs는 크므로 필요할 때만 불러온다.

/** 파일 → 2차원 배열(글자). .xlsx는 첫 시트, .csv/.tsv/.txt는 글로 읽는다. */
export async function readSpreadsheetFile(file) {
  const name = (file?.name || '').toLowerCase()
  if (name.endsWith('.xlsx')) {
    const { default: ExcelJS } = await import('exceljs')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await file.arrayBuffer())
    const ws = wb.worksheets[0]
    if (!ws) return []
    const rows = []
    ws.eachRow({ includeEmpty: false }, row => {
      const cells = []
      for (let c = 1; c <= row.cellCount; c += 1) cells.push(cellText(row.getCell(c).value))
      rows.push(cells)
    })
    return rows
  }
  if (name.endsWith('.xls')) throw new Error('예전 엑셀 형식(.xls)은 읽을 수 없어요. 엑셀에서 .xlsx로 저장하거나, 표를 복사해 붙여 넣어 주세요.')
  return textToRows(await file.text())
}

function cellText(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') {
    if (v.result !== undefined) return cellText(v.result) // 수식 셀은 계산 결과
    if (v.richText) return v.richText.map(t => t.text).join('')
    if (v.text !== undefined) return String(v.text)
    if (v instanceof Date) return v.toISOString().slice(0, 10)
  }
  return String(v)
}

/**
 * 내보내기 표 → .xlsx Blob. 시트: 측정 데이터 / 열 설명 / 데이터 정보. 숫자는 숫자 셀로 넣는다.
 * @param {{columns, rows}} table buildExportTable 결과
 * @param {Array<[string, string|number]>} info 데이터 정보 시트에 넣을 [항목, 값]
 */
export async function tableToXlsxBlob(table, info) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('측정 데이터')
  ws.addRow(table.columns.map(c => c.header))
  ws.getRow(1).font = { bold: true }
  for (const r of table.rows) ws.addRow(table.columns.map(c => (r[c.key] ?? null)))
  ws.columns.forEach((col, i) => { col.width = Math.max(8, Math.min(28, String(table.columns[i].header).length + 2)) })
  ws.views = [{ state: 'frozen', ySplit: 1 }]

  const desc = wb.addWorksheet('열 설명')
  desc.addRow(['열', '이름', '단위', '계산식'])
  desc.getRow(1).font = { bold: true }
  for (const c of table.columns) desc.addRow([c.header, c.label, c.unit, c.formula || ''])
  desc.addRow([])
  desc.addRow(['status 값', '뜻'])
  for (const [k, v] of Object.entries(STATUS_LABELS)) desc.addRow([k, v])
  desc.columns = [{ width: 30 }, { width: 18 }, { width: 10 }, { width: 24 }]

  const meta = wb.addWorksheet('데이터 정보')
  for (const row of info) meta.addRow(row)
  meta.columns = [{ width: 20 }, { width: 60 }]

  const buf = await wb.xlsx.writeBuffer()
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/**
 * 여러 시트 → .xlsx Blob. 첫 줄은 굵게, 고정.
 * @param {Array<{name: string, rows: Array<Array<string|number>>, widths?: number[]}>} sheets
 */
export async function sheetsToXlsxBlob(sheets) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name)
    for (const r of sh.rows) ws.addRow(r)
    ws.getRow(1).font = { bold: true }
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    if (sh.widths) ws.columns = sh.widths.map(width => ({ width }))
  }
  const buf = await wb.xlsx.writeBuffer()
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

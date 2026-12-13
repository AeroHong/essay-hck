import React, { useMemo, useState } from 'react'
import { parseNeisRows, guessColumn, planNeisFill } from '../../utils/neisTemplate.js'
import { downloadBlob } from '../../utils/spreadsheetFile.js'

// 나이스 수행평가 파일일괄등록 양식 채우기 — 나이스에서 받은 파일을 그대로 열어 영역 칸에 점수만 써서 다시 내려준다.
// 양식의 다른 칸·서식은 건드리지 않는다(칸은 양식처럼 글자로 넣는다).

function cellText(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') {
    if (v.result !== undefined) return cellText(v.result)
    if (v.richText) return v.richText.map(t => t.text).join('')
    if (v.text !== undefined) return String(v.text)
  }
  return String(v)
}

export default function NeisFillDialog({ book, onClose }) {
  const [file, setFile] = useState(null) // {name, wb, ws, neis}
  const [mapping, setMapping] = useState({}) // 영역 열 → {columnId, scale}
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function pick(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setError('')
    setBusy(true)
    try {
      if (!f.name.toLowerCase().endsWith('.xlsx')) throw new Error('나이스에서 내려받은 .xlsx 파일을 골라 주세요.')
      const { default: ExcelJS } = await import('exceljs')
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(await f.arrayBuffer())
      const ws = wb.worksheets[0]
      if (!ws) throw new Error('시트가 없는 파일입니다.')
      const rows = []
      for (let r = 1; r <= ws.rowCount; r += 1) {
        const row = ws.getRow(r)
        const cells = []
        for (let c = 1; c <= ws.columnCount; c += 1) cells.push(cellText(row.getCell(c).value))
        rows.push(cells)
      }
      const neis = parseNeisRows(rows)
      const guess = {}
      for (const area of neis.areas) {
        const col = guessColumn(area.name, book.columns)
        guess[area.col] = col ? { columnId: col.id, scale: area.max != null && col.max !== area.max } : null
      }
      setFile({ name: f.name, wb, ws, neis })
      setMapping(guess)
    } catch (err) {
      console.error('나이스 양식 읽기 실패:', err)
      setError(err.message || '파일을 읽지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  const plan = useMemo(() => (file ? planNeisFill(file.neis, book, mapping) : null), [file, book, mapping])

  function setArea(col, columnId) {
    const area = file.neis.areas.find(a => a.col === col)
    const c = book.columns.find(x => x.id === columnId)
    setMapping(m => ({ ...m, [col]: c ? { columnId, scale: area.max != null && c.max !== area.max } : null }))
  }

  async function download() {
    setBusy(true)
    try {
      // 열 때마다 원본에서 새로 써야 영역 연결을 바꿔 다시 받아도 앞의 값이 남지 않는다 — 대상 칸을 먼저 비운다
      for (const st of file.neis.students) {
        for (const area of file.neis.areas) {
          if (mapping[area.col]) file.ws.getCell(st.row + 1, area.col + 1).value = null
        }
      }
      for (const w of plan.writes) file.ws.getCell(w.row + 1, w.col + 1).value = w.value
      const buf = await file.wb.xlsx.writeBuffer()
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      downloadBlob(blob, file.name.replace(/\.xlsx$/i, '') + ' (점수 입력).xlsx')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="my-8 w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-900">나이스 양식에 점수 채우기</h2>
            <p className="mt-1 text-sm text-slate-500">
              나이스 <b>수행평가 파일일괄등록</b>에서 내려받은 양식(.xlsx)을 고르면, 영역마다 고른 배정 점수를 채워 다시 내려줍니다.
              학생은 <b>학번(반·번호)과 이름이 모두 맞을 때만</b> 채웁니다.
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100" aria-label="닫기">✕</button>
        </div>

        <label className={`mt-4 flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-sm ${file ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
          <input type="file" accept=".xlsx" className="hidden" onChange={pick} />
          {busy && !file ? '읽는 중…' : file ? `📄 ${file.name} — 다른 파일 고르기` : '📂 나이스 양식 파일 고르기'}
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}

        {file && plan && (
          <>
            <h3 className="mt-5 text-sm font-semibold text-slate-700">영역마다 넣을 배정</h3>
            <div className="mt-2 space-y-2">
              {file.neis.areas.map(area => {
                const m = mapping[area.col]
                const col = m && book.columns.find(c => c.id === m.columnId)
                return (
                  <div key={area.col} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                    <span className="min-w-[12rem] flex-1 font-medium text-slate-800">{area.name} <span className="text-xs font-normal text-slate-400">만점 {area.max ?? '?'}</span></span>
                    <span className="text-slate-400">←</span>
                    <select value={m?.columnId || ''} onChange={e => setArea(area.col, e.target.value)} className="min-w-[14rem] rounded-lg border border-slate-300 px-2 py-1 text-sm">
                      <option value="">(비워 두기)</option>
                      {book.columns.map(c => <option key={c.id} value={c.id}>{c.title} ({c.max}점)</option>)}
                    </select>
                    {col && area.max != null && col.max !== area.max && (
                      <label className="flex items-center gap-1 text-xs text-amber-800">
                        <input type="checkbox" checked={m.scale} onChange={e => setMapping(x => ({ ...x, [area.col]: { ...m, scale: e.target.checked } }))} />
                        {col.max}점 → {area.max}점으로 환산(소수 첫째 자리)
                      </label>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 p-3 text-sm">
              <p className="font-semibold text-slate-800">
                양식 학생 {file.neis.students.length}명 · 채울 칸 <span className="text-emerald-700">{plan.filled}개</span>
              </p>
              {plan.over.length > 0 && (
                <p className="mt-1 text-red-600">⚠️ 만점보다 큰 점수 {plan.over.length}칸: {plan.over.slice(0, 5).map(o => `${o.name}(${o.area} ${o.score}/${o.max})`).join(', ')}{plan.over.length > 5 ? ' …' : ''} — 환산을 켜거나 배정을 확인하세요.</p>
              )}
              {plan.unmatched.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-amber-700">못 찾은 학생 {plan.unmatched.length}명(비워 둠)</summary>
                  <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                    {plan.unmatched.map(u => <li key={u.row}>{u.classNo}반 {u.number}번 {u.name} — {u.reason}</li>)}
                  </ul>
                </details>
              )}
              {plan.blanks.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-amber-700">점수가 없어 비워 둔 칸 {plan.blanks.length}개</summary>
                  <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                    {plan.blanks.map((b, i) => <li key={i}>{b.name} · {b.area} — {b.reason}</li>)}
                  </ul>
                </details>
              )}
              <p className="mt-2 text-xs text-slate-400">내려받은 파일을 나이스에 올리기 전에 한 번 열어 확인해 주세요. 비워 둔 칸은 나이스에 이미 있는 점수를 지우지 않는지 나이스 안내도 확인하세요.</p>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">닫기</button>
              <button disabled={busy || plan.filled === 0} onClick={download} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
                ⬇ 점수 넣은 양식 받기
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

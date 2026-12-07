import React from 'react'
import { normalizeTableSpec, fitCells, pasteIntoCells } from '../../utils/tableAnswer.js'

/**
 * 표 입력 응답의 학생 입력 칸. 값이 바뀔 때마다 cells(칸 값)를 넘긴다 — HTML 만들기는 부르는 쪽에서.
 * 스프레드시트에서 여러 칸을 복사해 붙여넣으면 그 칸부터 나눠 채운다.
 * @param {{spec: object, cells: string[][]|undefined, onChange: (cells: string[][]) => void, disabled?: boolean}} props
 */
export default function TableAnswerInput({ spec, cells, onChange, disabled = false }) {
  const s = normalizeTableSpec(spec)
  const data = fitCells(s, cells)
  const hasRowLabels = s.rows.some(Boolean) || Boolean(s.corner)

  function setCell(r, c, value) {
    const next = data.map(row => [...row])
    next[r][c] = value
    onChange(next)
  }

  function onPaste(e, r, c) {
    const next = pasteIntoCells(data, r, c, e.clipboardData?.getData('text/plain'))
    if (!next) return
    e.preventDefault()
    onChange(next)
  }

  /** Enter는 아래 칸으로(표 입력이 빨라지게) */
  function onKeyDown(e, r, c) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    e.currentTarget.closest('table')?.querySelector(`[data-cell="${r + 1}-${c}"]`)?.focus()
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-slate-100 text-left text-xs font-semibold text-slate-700">
            {hasRowLabels && <th className="border-b border-r border-gray-200 px-3 py-2">{s.corner}</th>}
            {s.columns.map((col, c) => <th key={c} className="border-b border-gray-200 px-3 py-2">{col}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.map((row, r) => (
            <tr key={r} className="border-b border-gray-100 last:border-0">
              {hasRowLabels && <th scope="row" className="whitespace-nowrap border-r border-gray-200 bg-slate-50 px-3 py-1.5 text-left text-xs font-semibold text-slate-700">{s.rows[r]}</th>}
              {row.map((value, c) => (
                <td key={c} className="px-1.5 py-1">
                  <input
                    data-cell={`${r}-${c}`}
                    value={value}
                    onChange={e => setCell(r, c, e.target.value)}
                    onPaste={e => onPaste(e, r, c)}
                    onKeyDown={e => onKeyDown(e, r, c)}
                    disabled={disabled}
                    aria-label={`${s.rows[r] || `${r + 1}행`} · ${s.columns[c]}`}
                    className="min-h-[40px] w-full min-w-[90px] rounded-lg border border-gray-200 px-2.5 text-sm tabular-nums focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-50 disabled:text-gray-500"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

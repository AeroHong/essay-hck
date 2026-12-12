import React, { useState } from 'react'
import { finishRubricRows, sumPoints } from '../../utils/grading.js'

const newId = () => `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const inputClass = 'rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'

export const firstRubricRow = (mode, max) => ({ id: newId(), text: '', points: String(mode === 'levels' && max > 0 ? max : 1) })

/** 채점 기준(더하기)·단계(하나 고르기) 줄 편집. 입력 중인 점수는 글자 그대로 두고, 저장할 때 finishRubricRows로 정리한다. */
export function RubricRows({ mode, rows, max, onChange }) {
  const isLevels = mode === 'levels'
  const patch = (id, change) => onChange(rows.map(r => (r.id === id ? { ...r, ...change } : r)))
  const kept = finishRubricRows(rows)
  const total = sumPoints(kept)
  let warning = ''
  if (max > 0 && kept.length) {
    if (isLevels && kept.some(r => r.points > max)) warning = `배점(${max}점)보다 큰 단계는 ${max}점으로 매겨집니다.`
    if (!isLevels && total !== max) warning = `기준의 합이 ${total}점이라 배점(${max}점)과 다릅니다.`
  }

  return (
    <>
      {rows.map((r, i) => (
        <div key={r.id} className="flex items-center gap-1.5">
          <span className="w-4 shrink-0 text-center text-xs font-bold text-gray-400">{i + 1}</span>
          <input
            className={`${inputClass} min-w-0 flex-1`}
            value={r.text}
            onChange={e => patch(r.id, { text: e.target.value })}
            placeholder={isLevels ? '예: 근거가 부족함' : '예: 식을 바르게 씀'}
            aria-label={`${i + 1}번 내용`}
          />
          <input
            type="number" min="0" step="0.5"
            className={`${inputClass} w-16 text-right`}
            value={r.points}
            onChange={e => patch(r.id, { points: e.target.value })}
            aria-label={`${i + 1}번 점수`}
          />
          <button type="button" onClick={() => onChange(rows.filter(x => x.id !== r.id))} className="px-1 text-gray-300 hover:text-red-500" aria-label={`${i + 1}번 삭제`}>✕</button>
        </div>
      ))}
      {rows.length < 9 && (
        <button type="button" onClick={() => onChange([...rows, { id: newId(), text: '', points: '1' }])} className="text-xs font-medium text-indigo-600 hover:text-indigo-800">
          + {isLevels ? '단계' : '기준'} 추가
        </button>
      )}
      {warning && <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">{warning}</p>}
    </>
  )
}

/** 채점 화면용 — 저장 버튼이 있는 편집 칸 */
export default function RubricEditor({ mode, items, max, saving, onSave, onCancel }) {
  const [rows, setRows] = useState(() => (items.length ? items.map(it => ({ ...it, points: String(it.points) })) : [firstRubricRow(mode, max)]))
  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); onSave(finishRubricRows(rows)) }}>
      <RubricRows mode={mode} rows={rows} max={max} onChange={setRows} />
      <p className="text-xs text-gray-400">이미 매긴 점수는 바뀌지 않습니다. 학생에게는 보이지 않습니다.</p>
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-gray-200 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">취소</button>
        <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40">{saving ? '저장 중...' : '기준 저장'}</button>
      </div>
    </form>
  )
}

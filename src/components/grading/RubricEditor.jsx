import React, { useState } from 'react'
import { finishRubricRows, SCORE_STEP, sumPoints } from '../../utils/grading.js'

const newId = () => `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
// 감점 방식에서 한 번에 넣는 흔한 감점(0.5점)
const COMMON_DEDUCTIONS = ['단위를 잘못 쓰거나 빠뜨림', '반올림·자릿수가 틀림', '풀이 과정을 쓰지 않음', '계산 실수']
const inputClass = 'rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'

export const firstRubricRow = (mode, max) => ({ id: newId(), text: '', points: String(mode === 'levels' && max > 0 ? max : mode === 'deductions' ? SCORE_STEP : 1) })

/** 채점 기준(더하기)·감점(빼기)·단계(하나 고르기) 줄 편집. 입력 중인 점수는 글자 그대로 두고, 저장할 때 finishRubricRows로 정리한다. */
export function RubricRows({ mode, rows, max, onChange }) {
  const isLevels = mode === 'levels'
  const isDeduct = mode === 'deductions'
  const noun = isLevels ? '단계' : isDeduct ? '감점' : '기준'
  const add = text => onChange([...rows.filter(r => !text || r.text.trim()), { ...firstRubricRow('', 0), text, points: String(isDeduct ? SCORE_STEP : 1) }])
  const patch = (id, change) => onChange(rows.map(r => (r.id === id ? { ...r, ...change } : r)))
  const kept = finishRubricRows(rows)
  const total = sumPoints(kept)
  let warning = ''
  if (max > 0 && kept.length) {
    if (isLevels && kept.some(r => r.points > max)) warning = `배점(${max}점)보다 큰 단계는 ${max}점으로 매겨집니다.`
    if (isDeduct && total > max) warning = `감점을 모두 더하면 ${total}점입니다. 배점(${max}점)보다 많이 빼도 0점 아래로는 내려가지 않습니다.`
    if (!isLevels && !isDeduct && total !== max) warning = `기준의 합이 ${total}점이라 배점(${max}점)과 다릅니다.`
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
            placeholder={isLevels ? '예: 근거가 부족함' : isDeduct ? '예: 답을 km 단위로 쓰지 않음' : '예: 식을 바르게 씀'}
            aria-label={`${i + 1}번 내용`}
          />
          {isDeduct && <span className="text-sm font-bold text-gray-500">−</span>}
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
        <button type="button" onClick={() => add('')} className="text-xs font-medium text-indigo-600 hover:text-indigo-800">
          + {noun} 추가
        </button>
      )}
      {isDeduct && rows.length < 9 && (
        <div className="flex flex-wrap gap-1.5">
          {COMMON_DEDUCTIONS.filter(text => !rows.some(r => r.text.trim() === text)).map(text => (
            <button key={text} type="button" onClick={() => add(text)} className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-50">+ {text}</button>
          ))}
        </div>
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
        <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40">{saving ? '저장 중...' : mode === 'deductions' ? '감점 저장' : '기준 저장'}</button>
      </div>
    </form>
  )
}

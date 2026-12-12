import React from 'react'
import { normalizeRubric, RUBRIC_MODES } from '../../utils/grading.js'
import { firstRubricRow, RubricRows } from './RubricEditor.jsx'

const fieldClass = 'w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'

/**
 * 문항 편집 화면의 모범답안·채점 기준 칸. 문항 세트를 저장할 때 함께 저장된다(services/rubrics.js).
 * @param {{value:object|undefined, max:number, label:string, onChange:(rubric:object)=>void}} props
 */
export default function RubricField({ value, max, label, onChange }) {
  const mode = value?.mode || normalizeRubric(value).mode
  const rows = value?.[mode] || []
  const hasRows = mode === 'criteria' || mode === 'levels'
  const patch = change => onChange({ mode, ...value, ...change })
  const changeMode = next => patch({
    mode: next,
    ...((next === 'criteria' || next === 'levels') && !value?.[next]?.length && { [next]: [firstRubricRow(next, max)] })
  })
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-gray-200 bg-gray-50 p-3">
      <p className="text-xs text-gray-400"><b className="text-gray-600">모범답안·채점 기준 (선택)</b> 학생에게는 보이지 않습니다. 채점 화면과 AI 채점 연계에 그대로 쓰입니다.</p>
      <label className="block text-xs text-gray-500">
        모범답안·채점할 때 주의할 점
        <textarea
          rows={3}
          value={value?.aiNote || ''}
          onChange={e => patch({ aiNote: e.target.value })}
          placeholder="예: W = 400 - 300 = 100 J, 열효율 0.25. 단위를 빠뜨려도 감점하지 않음"
          aria-label={`${label} 모범답안`}
          className={`${fieldClass} mt-1 text-gray-800`}
        />
      </label>
      <label className="block text-xs text-gray-500">
        채점 방식
        <select value={mode} onChange={e => changeMode(e.target.value)} aria-label={`${label} 채점 방식`} className={`${fieldClass} mt-1 text-gray-800`}>
          {Object.entries(RUBRIC_MODES).map(([id, m]) => <option key={id} value={id}>{m.label}</option>)}
        </select>
      </label>
      {hasRows && <div className="space-y-2"><RubricRows mode={mode} rows={rows} max={max} onChange={next => patch({ [mode]: next })} /></div>}
    </div>
  )
}

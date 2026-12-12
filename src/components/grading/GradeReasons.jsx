import React from 'react'

/**
 * 학생에게 보여 주는 채점 이유(utils/grading.js gradeReason이 만든 값) — 학생 화면과 인쇄물이 같이 쓴다.
 * @param {{value:{mode:string, items:Array<{text:string, points:number, on:boolean}>, extra:number}|undefined}} props
 */
export default function GradeReasons({ value }) {
  if (!value) return null
  const deduct = value.mode === 'deductions'
  return (
    <ul aria-label="채점 이유" className="mb-2 space-y-1 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2 text-xs text-gray-700">
      {value.items.map((it, i) => (
        <li key={i} className="flex items-start justify-between gap-3">
          <span className={it.on || deduct ? '' : 'text-gray-400'}>
            {!deduct && <span aria-hidden="true" className="mr-1 font-bold">{it.on ? '✓' : '✗'}</span>}
            {it.text}
            {!deduct && !it.on && <span className="sr-only"> (충족하지 못함)</span>}
          </span>
          <span className="shrink-0 font-semibold tabular-nums">{deduct ? `−${it.points}` : it.on ? `${value.mode === 'criteria' ? '+' : ''}${it.points}` : '0'}점</span>
        </li>
      ))}
      {value.extra > 0 && <li className="flex justify-between gap-3"><span>그 밖의 감점</span><span className="font-semibold tabular-nums">−{value.extra}점</span></li>}
    </ul>
  )
}

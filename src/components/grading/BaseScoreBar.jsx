import React, { useState } from 'react'
import { baseScoreOf, finalTotal, maxTotal } from '../../utils/grading.js'

/**
 * 배정의 기본점수 설정(대시보드). 저장하기 전에 몇 명의 총점이 올라가는지 보여 준다.
 * @param {{assignment:object, template:object, submissions:object[], onSave:(value:number|null)=>Promise<boolean>}} props onSave는 저장했으면 true
 */
export default function BaseScoreBar({ assignment, template, submissions, onSave }) {
  const [draft, setDraft] = useState(null) // null이면 보기만, 문자열이면 입력 중
  const [saving, setSaving] = useState(false)
  const top = maxTotal(template)
  if (!(top > 0)) return null

  const editing = draft != null
  const value = editing ? Number(draft) : baseScoreOf(assignment)
  const valid = value > 0 && value <= top
  const submitted = submissions.filter(s => s.status === 'submitted')
  const totals = submitted.map(s => finalTotal({ baseScore: value }, template, s))
  const raised = totals.filter(t => t.raised).length
  const waiting = totals.filter(t => !t.complete).length

  async function save(next) {
    setSaving(true)
    if (await onSave(next)) setDraft(null)
    setSaving(false)
  }

  const effect = `${raised}명의 총점이 ${value}점으로 올라갑니다${waiting ? ` · 채점이 덜 끝난 ${waiting}명은 모두 채점하면 적용` : ''}`
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm text-gray-700">
      {!editing ? (
        <>
          <span><b>기본점수</b> {valid ? `${value}점` : '없음'}</span>
          {valid && <span className="text-xs text-gray-500">{raised}명에게 적용{waiting ? ` · 채점이 덜 끝난 ${waiting}명은 모두 채점하면 적용` : ''}</span>}
          <button type="button" onClick={() => setDraft(valid ? String(value) : '')} className="ml-auto text-xs font-semibold text-indigo-600 hover:underline">{valid ? '바꾸기' : '정하기'}</button>
        </>
      ) : (
        <form onSubmit={e => { e.preventDefault(); if (valid) save(value) }} className="flex w-full flex-wrap items-center gap-x-3 gap-y-2">
          <label className="flex items-center gap-2 font-bold">
            기본점수
            <input type="number" min="0" max={top} step="any" autoFocus value={draft} disabled={saving} onChange={e => setDraft(e.target.value)} className="w-20 rounded-lg border border-gray-200 px-2 py-1 text-right font-normal focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            <span className="font-normal text-gray-500">/ {top}점</span>
          </label>
          <span className="text-xs text-gray-600">
            {valid ? effect : draft === '' ? '제출한 학생의 총점이 이보다 낮으면 이 점수로 올립니다. 문항별 점수는 그대로입니다.' : `0보다 크고 ${top} 이하인 점수를 적어 주세요.`}
          </span>
          <span className="ml-auto flex gap-2 text-xs font-semibold">
            {baseScoreOf(assignment) > 0 && <button type="button" disabled={saving} onClick={() => save(null)} className="rounded-lg px-3 py-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40">없애기</button>}
            <button type="button" disabled={saving} onClick={() => setDraft(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-40">취소</button>
            <button type="submit" disabled={saving || !valid} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700 disabled:opacity-40">{saving ? '저장 중…' : '저장'}</button>
          </span>
        </form>
      )}
    </div>
  )
}

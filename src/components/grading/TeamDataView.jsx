import React, { useEffect, useMemo, useState } from 'react'
import { subscribeRows } from '../../services/dataSets.js'
import { buildExportTable, planRows, STATUS_LABELS } from '../../utils/dataCollection.js'

const SHORT_STATUS = { valid: '유효', check: '검토', excluded: '제외', missing: '미입력' }

const STATUS_TONE = { valid: 'text-gray-500', check: 'text-amber-700', excluded: 'text-red-600 line-through', missing: 'text-gray-300' }

/**
 * 채점 화면의 공동 데이터 문항 — 이 학생 모둠이 맡은 행과 누가 입력했는지.
 * 모둠 전체 행을 보여 주고, 이 학생이 마지막으로 입력한 행은 강조한다(기여 확인용).
 * @param {{design: object, place: {set: object, team: number}|null, studentUid: string}} props
 */
export default function TeamDataView({ design, place, studentUid }) {
  const setId = place?.set.id
  const [saved, setSaved] = useState(null)
  useEffect(() => {
    if (!setId) return
    setSaved(null)
    return subscribeRows(setId, rows => setSaved(rows || {}))
  }, [setId])

  const view = useMemo(() => {
    if (!design || !place || !saved) return null
    const plan = planRows(design).filter(p => p.team === place.team)
    const { columns, rows } = buildExportTable(design, plan, saved, { includeEmpty: true })
    const decimals = Object.fromEntries([...(design.measures || []), ...(design.derived || [])].map(v => [v.symbol, v.decimals]))
    const list = rows.map((r, i) => ({ ...r, saved: saved[plan[i].id] }))
    const cols = columns.filter(c => !['team', 'status'].includes(c.key) && !(design.constants || []).some(k => k.symbol === c.key))
    return {
      cols,
      decimals,
      list,
      filled: list.filter(r => r.status !== 'missing').length,
      mine: list.filter(r => r.saved?.updatedBy === studentUid).length
    }
  }, [design, place, saved, studentUid])

  if (!design) return <p className="text-sm text-gray-400">이 배정에는 공동 데이터 설계가 없어요.</p>
  if (!place) {
    return (
      <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
        공동 데이터 명단에서 이 학생의 모둠을 찾지 못했어요. 대시보드의 공동 데이터 화면에서 반 전체 표를 확인해 주세요.
      </p>
    )
  }
  if (!view) return <div className="flex justify-center py-8"><div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /></div>

  const fmt = (c, v) => (typeof v === 'number' && view.decimals[c.key] != null ? v.toFixed(view.decimals[c.key]) : v ?? '')
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <b>📊 {place.set.label} {place.team}모둠</b>
        <span>채운 행 {view.filled} / {view.list.length}</span>
        <span>이 학생이 입력한 행 <b>{view.mine}개</b></span>
      </p>
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              {view.cols.map(c => <th key={c.key} className="whitespace-nowrap px-2 py-1.5 text-left font-medium">{c.key === 'row_id' ? '행' : c.key === 'trial' ? '반복' : `${c.label}${c.unit ? ` (${c.unit})` : ''}`}</th>)}
              <th className="px-2 py-1.5 text-left font-medium">상태</th>
              <th className="px-2 py-1.5 text-left font-medium">입력</th>
            </tr>
          </thead>
          <tbody>
            {view.list.map(r => {
              const mine = r.saved?.updatedBy === studentUid
              return (
                <tr key={r.row_id} className={`border-t border-gray-100 ${mine ? 'bg-indigo-50/60' : ''}`}>
                  {view.cols.map(c => <td key={c.key} className="whitespace-nowrap px-2 py-1">{fmt(c, r[c.key])}</td>)}
                  <td className={`whitespace-nowrap px-2 py-1 ${STATUS_TONE[r.status] || ''}`} title={[STATUS_LABELS[r.status], r.saved?.excludeReason].filter(Boolean).join(' — ')}>{SHORT_STATUS[r.status]}</td>
                  <td className={`whitespace-nowrap px-2 py-1 ${mine ? 'font-semibold text-indigo-700' : 'text-gray-500'}`}>{r.saved?.updatedByName || ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-gray-400">입력한 사람은 그 행을 마지막으로 저장한 학생입니다.</p>
    </div>
  )
}

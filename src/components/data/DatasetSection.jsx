import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { useMyDataPlacement } from '../../hooks/useMyDataPlacement.js'
import DataTablePanel from './DataTablePanel.jsx'

/**
 * 보고서 양식의 '📊 공동 데이터' 섹션(학생 작성 화면) — 내 반의 학급 데이터표를 보여 주고 내려받게 한다.
 * 입력은 공동 데이터 화면(/data/:id)에서 한다.
 */
export default function DatasetSection({ assignment }) {
  const navigate = useNavigate()
  const { user, userInfo, userRole } = useAuth()
  const design = assignment?.dataCollection?.design
  const { sets, placement } = useMyDataPlacement(assignment?.id, user, userInfo, userRole)

  if (!design) {
    return <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-400">이 과제에는 공동 데이터 수집이 켜져 있지 않아요.</p>
  }
  if (sets === null) return <p className="py-6 text-center text-sm text-gray-400">불러오는 중…</p>
  if (!placement) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-500">
        아직 반·모둠이 정해지지 않았어요.
        <button onClick={() => navigate(`/data/${assignment.id}`)} className="ml-2 font-semibold text-emerald-700 underline">공동 데이터 화면으로 →</button>
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-gray-200 bg-canvas p-2">
      {placement.source === 'preview' && (
        <p className="mb-2 rounded-lg bg-violet-50 px-3 py-1.5 text-xs text-violet-800">
          👀 교사 미리보기 — {placement.set.label} · {placement.team}모둠으로 보고 있어요. 반·모둠은 공동 데이터 화면에서 바꿀 수 있어요.
        </p>
      )}
      <DataTablePanel set={placement.set} design={design} assignment={assignment} myTeam={placement.team} compact />
    </div>
  )
}

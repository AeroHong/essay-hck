import React, { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { getAssignment } from '../../services/essay.js'
import { subscribeDataSets } from '../../services/dataSets.js'
import { groupMembersByTeam } from '../../utils/dataCollection.js'
import GroupPrintSheets, { GROUP_PRINT_CSS } from '../../components/groups/GroupPrintSheets.jsx'

/**
 * 모둠 편성표 인쇄 — 공동 데이터 관리의 '모둠 편성' 탭에서 새 탭으로 연다.
 * ?set=<데이터 세트 id | all>&kind=overview|cards
 */
export default function GroupPrintPage() {
  const { assignmentId } = useParams()
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const [assignment, setAssignment] = useState(null)
  const [sets, setSets] = useState(null)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [perPage, setPerPage] = useState(2)
  const [showNone, setShowNone] = useState(true)
  const [roleColumn, setRoleColumn] = useState(false)
  const [signColumn, setSignColumn] = useState(false)
  const [landscape, setLandscape] = useState(true)

  const setId = params.get('set') || 'all'
  const kind = params.get('kind') === 'cards' ? 'cards' : 'overview'
  const setParam = (k, v) => setParams(p => { const n = new URLSearchParams(p); n.set(k, v); return n }, { replace: true })

  useEffect(() => {
    if (!user) return
    getAssignment(assignmentId).then(a => {
      if (!a || a.createdBy !== user.uid) { setError('이 배정을 관리할 권한이 없습니다.'); return }
      setAssignment(a)
      setTitle(a.dataCollection?.design?.title || a.title || '')
    }).catch(() => setError('배정을 불러오지 못했습니다.'))
  }, [assignmentId, user])

  useEffect(() => {
    if (!assignment) return
    return subscribeDataSets(assignmentId, (list, err) => {
      if (err) setError('모둠 명단을 불러오지 못했습니다.')
      else setSets(list || [])
    })
  }, [assignment, assignmentId])

  const teamCount = Number(assignment?.dataCollection?.design?.teamCount) || 1
  const groups = useMemo(() => {
    if (!sets) return []
    const chosen = setId === 'all' ? sets : sets.filter(s => s.id === setId)
    return chosen.map(s => ({ label: s.label || '반', ...groupMembersByTeam(s.members, teamCount) }))
  }, [sets, setId, teamCount])

  useEffect(() => {
    document.title = `${title || '모둠'} 편성표`
  }, [title])

  if (error) return <div className="p-10 text-center text-gray-500">{error}</div>
  if (!sets) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
      </div>
    )
  }

  const pill = active => `rounded-full px-3 py-1.5 text-xs font-semibold ${active ? 'bg-indigo-600 text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`
  const hasAnyone = groups.some(g => g.teams.some(t => t.length))

  return (
    <div className="min-h-screen bg-gray-100 print:bg-white">
      <style>{GROUP_PRINT_CSS}</style>

      <div className="sticky top-0 z-10 border-b border-gray-200 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
          <p className="mr-auto font-bold text-gray-800">🖨 모둠 편성표 인쇄</p>
          <div className="flex gap-1">
            <button onClick={() => setParam('kind', 'overview')} className={pill(kind === 'overview')}>전체 모둠표</button>
            <button onClick={() => setParam('kind', 'cards')} className={pill(kind === 'cards')}>모둠별 명단</button>
          </div>
          <select value={setId} onChange={e => setParam('set', e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm" aria-label="반 고르기">
            {sets.length > 1 && <option value="all">모든 반 ({sets.length})</option>}
            {sets.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <button onClick={() => window.print()} disabled={!hasAnyone} className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-40">인쇄하기</button>
          <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
            <label className="flex items-center gap-1.5">
              제목
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder="(없으면 비워 두기)" className="w-56 rounded border border-gray-200 px-2 py-1" />
            </label>
            {kind === 'overview' ? (
              <>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={landscape} onChange={e => setLandscape(e.target.checked)} />가로 방향</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={showNone} onChange={e => setShowNone(e.target.checked)} />모둠 미정 학생 표시</label>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1">
                  한 장에
                  {[1, 2, 4].map(n => <button key={n} onClick={() => setPerPage(n)} className={pill(perPage === n)}>{n}모둠</button>)}
                </span>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={roleColumn} onChange={e => setRoleColumn(e.target.checked)} />역할 칸</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={signColumn} onChange={e => setSignColumn(e.target.checked)} />확인 칸</label>
              </>
            )}
            <span className="text-gray-400">인쇄 창의 '머리글과 바닥글'은 꺼 주세요{kind === 'overview' && landscape ? ' · 방향은 자동으로 가로가 돼요' : ''}</span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto px-4 py-6 print:overflow-visible print:p-0">
        {hasAnyone
          ? <GroupPrintSheets groups={groups} kind={kind} title={title} perPage={perPage} showNone={showNone} roleColumn={roleColumn} signColumn={signColumn} landscape={landscape} />
          : <p className="py-16 text-center text-sm text-gray-500">아직 모둠에 배치된 학생이 없어요. 모둠 편성 탭에서 먼저 모둠을 나눠 주세요.</p>}
      </div>
    </div>
  )
}

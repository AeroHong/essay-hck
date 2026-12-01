import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { getAssignment } from '../../services/essay.js'
import { subscribeDataSets, createDataSet, updateDataSet, deleteDataSet, subscribeRows } from '../../services/dataSets.js'
import { memberKey } from '../../utils/dataCollection.js'
import AppHeader from '../../components/brand/AppHeader.jsx'
import GroupingImport from '../../components/data/GroupingImport.jsx'
import DataTablePanel from '../../components/data/DataTablePanel.jsx'

/**
 * 교사: 공동 데이터 수집 관리 — 반(데이터 세트)마다 모둠 편성과 학급 데이터를 본다.
 * 배정 문서의 dataCollection.design이 어떤 행이 있는지 정하고, 반마다 essayDataSets 문서 하나가 있다.
 */
export default function DataCollectionAdmin() {
  const { assignmentId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [assignment, setAssignment] = useState(null)
  const [sets, setSets] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const [tab, setTab] = useState('data')

  useEffect(() => {
    if (!user) return
    getAssignment(assignmentId).then(a => {
      if (!a || a.createdBy !== user.uid) { setError('이 배정을 관리할 권한이 없습니다.'); return }
      if (!a.dataCollection?.design) { setError('이 배정은 공동 데이터 수집이 꺼져 있습니다. 배정 수정에서 켜 주세요.'); return }
      setAssignment(a)
    }).catch(() => setError('배정을 불러오지 못했습니다.'))
  }, [assignmentId, user])

  useEffect(() => {
    if (!assignment) return
    return subscribeDataSets(assignmentId, (list, err) => {
      if (err) { setError('데이터 세트를 불러오지 못했습니다. (권한 규칙 배포 여부를 확인해 주세요)'); return }
      setSets(list)
    })
  }, [assignment, assignmentId])

  // 처음 들어오면 첫 반을 고른다. 지운 반이 고른 상태였으면 첫 반으로.
  useEffect(() => {
    if (!sets?.length) return
    if (!sets.some(s => s.id === selectedId)) setSelectedId(sets[0].id)
  }, [sets, selectedId])

  const design = assignment?.dataCollection?.design
  const selected = sets?.find(s => s.id === selectedId) || null

  async function handleAddSet() {
    const label = window.prompt('반 이름을 입력하세요 (예: 1반, 3-2)', sets?.length ? '' : '1반')
    if (!label?.trim()) return
    const id = await createDataSet(assignment, label)
    setSelectedId(id)
    setTab('members')
  }

  if (error) {
    return (
      <div className="min-h-screen bg-canvas">
        <AppHeader title="공동 데이터" onBack={() => navigate(`/admin/assignments/${assignmentId}`)} />
        <p className="p-10 text-center text-gray-500">{error}</p>
      </div>
    )
  }
  if (!assignment || sets === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas">
      <AppHeader title={`📊 공동 데이터 — ${assignment.title || ''}`} onBack={() => navigate(`/admin/assignments/${assignmentId}`)} />
      <main className="mx-auto max-w-6xl space-y-4 p-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <p className="text-sm font-bold text-gray-900">{design.title || '공동 데이터 수집'}</p>
          {design.question && <p className="mt-0.5 text-xs text-gray-500">{design.question}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {sets.map(s => (
              <button
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${s.id === selectedId ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
              >
                {s.label}{s.status === 'locked' && ' 🔒'}
              </button>
            ))}
            <button onClick={handleAddSet} className="rounded-full border border-dashed border-indigo-300 px-3.5 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50">
              + 반 추가
            </button>
          </div>
          {sets.length === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              먼저 반을 추가하세요. 반마다 데이터표가 따로 만들어지고, 학생은 모둠 명단(학번)으로 자기 반을 찾아 들어갑니다.
              한 반만 가르치면 반 하나만 만들면 됩니다.
            </p>
          )}
        </div>

        {selected && (
          <>
            <div className="flex items-center gap-1 border-b border-gray-200">
              {[['data', '데이터'], ['members', `모둠 편성 (${Object.keys(selected.members || {}).length}명)`]].map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
                >
                  {label}
                </button>
              ))}
              <div className="ml-auto pb-1">
                <SetMenu set={selected} />
              </div>
            </div>
            {tab === 'members'
              ? <MembersPanel set={selected} design={design} />
              : <DataTablePanel set={selected} design={design} assignment={assignment} teacher />}
          </>
        )}
      </main>
    </div>
  )
}

function SetMenu({ set }) {
  const [rowCount, setRowCount] = useState(null)
  useEffect(() => subscribeRows(set.id, rows => setRowCount(rows ? Object.keys(rows).length : null)), [set.id])

  async function rename() {
    const label = window.prompt('반 이름', set.label)
    if (label?.trim() && label.trim() !== set.label) await updateDataSet(set.id, { label: label.trim() })
  }
  async function remove() {
    const msg = rowCount
      ? `'${set.label}'과 입력된 측정 행 ${rowCount}개를 모두 지울까요? 되돌릴 수 없습니다.`
      : `'${set.label}'을 지울까요?`
    if (!window.confirm(msg)) return
    await deleteDataSet(set.id)
  }
  return (
    <div className="flex gap-2 text-xs">
      <button onClick={rename} className="text-gray-500 hover:text-indigo-700">이름 바꾸기</button>
      <button onClick={remove} className="text-gray-400 hover:text-red-600">반 삭제</button>
    </div>
  )
}

/** 모둠 편성 — 가져오기 + 학생마다 모둠 바꾸기·추가·삭제 */
function MembersPanel({ set, design }) {
  const teamCount = Number(design.teamCount) || 1
  const [importing, setImporting] = useState(false)
  const [newNo, setNewNo] = useState('')
  const [newName, setNewName] = useState('')
  const [newTeam, setNewTeam] = useState(1)
  const members = set.members || {}

  const byTeam = useMemo(() => {
    const teams = Array.from({ length: teamCount }, () => [])
    const none = []
    for (const [key, m] of Object.entries(members)) {
      const entry = { key, ...m }
      if (m.team && m.team <= teamCount) teams[m.team - 1].push(entry)
      else none.push(entry)
    }
    const byNo = (a, b) => (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true }) || (a.name || '').localeCompare(b.name || '', 'ko')
    teams.forEach(t => t.sort(byNo))
    none.sort(byNo)
    return { teams, none }
  }, [members, teamCount])

  const save = next => updateDataSet(set.id, { members: next })
  const moveTo = (key, team) => save({ ...members, [key]: { ...members[key], team: team || null } })
  const remove = key => {
    const next = { ...members }
    delete next[key]
    return save(next)
  }
  async function add() {
    if (!newNo.trim() && !newName.trim()) return
    const m = { no: newNo.trim(), name: newName.trim(), team: Number(newTeam) || null }
    await save({ ...members, [memberKey(m)]: m })
    setNewNo('')
    setNewName('')
  }

  const memberChip = m => (
    <li key={m.key} className="flex items-center gap-1.5 text-xs">
      <span className="flex-1 truncate text-gray-800">{m.no} {m.name}</span>
      <select value={m.team || ''} onChange={e => moveTo(m.key, Number(e.target.value))} className="rounded border border-gray-200 px-1 py-0.5 text-[11px]" title="모둠 바꾸기">
        <option value="">-</option>
        {Array.from({ length: teamCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}모둠</option>)}
      </select>
      <button onClick={() => remove(m.key)} className="text-gray-300 hover:text-red-500" title="명단에서 빼기">✕</button>
    </li>
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white p-4">
        <button onClick={() => setImporting(true)} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700">
          📥 모둠 편성 가져오기 (명단·성적 파일)
        </button>
        <p className="text-xs text-gray-500">
          학생은 이 명단의 <b>학번</b>(없으면 이름)으로 자기 모둠을 찾습니다. 명단이 비어 있으면 학생이 모둠 번호를 직접 고릅니다.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {byTeam.teams.map((list, i) => (
          <div key={i} className="rounded-2xl border border-gray-200 bg-white p-3">
            <p className="mb-2 text-sm font-bold text-indigo-700">{i + 1}모둠 <span className="font-normal text-gray-400">· {list.length}명</span></p>
            <ul className="space-y-1">{list.map(memberChip)}</ul>
          </div>
        ))}
      </div>
      {byTeam.none.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <p className="mb-2 text-sm font-bold text-amber-800">모둠 없음 · {byTeam.none.length}명</p>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-3">{byTeam.none.map(memberChip)}</ul>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-xs">
        <span className="pb-1.5 font-semibold text-gray-600">학생 한 명 추가</span>
        <input value={newNo} onChange={e => setNewNo(e.target.value)} placeholder="학번" className="w-24 rounded border border-gray-200 px-2 py-1.5" />
        <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="이름" className="w-28 rounded border border-gray-200 px-2 py-1.5" />
        <select value={newTeam} onChange={e => setNewTeam(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1.5">
          {Array.from({ length: teamCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}모둠</option>)}
        </select>
        <button onClick={add} className="rounded-lg border border-indigo-300 px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-50">추가</button>
      </div>

      {importing && (
        <GroupingImport
          teamCount={teamCount}
          hasExisting={Object.keys(members).length > 0}
          onSave={save}
          onClose={() => setImporting(false)}
        />
      )}
    </div>
  )
}

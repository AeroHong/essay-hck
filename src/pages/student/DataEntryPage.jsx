import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { subscribeAssignment } from '../../services/essay.js'
import { subscribeRows, saveRow } from '../../services/dataSets.js'
import {
  planRows, compileDerived, rowValues, formatNumber, parseMeasureInput, formatCond
} from '../../utils/dataCollection.js'
import { useMyDataPlacement } from '../../hooks/useMyDataPlacement.js'
import DataTablePanel from '../../components/data/DataTablePanel.jsx'
import AccountSwitcher from '../../components/AccountSwitcher.jsx'

/**
 * 학생: 공동 데이터 입력 — /data/:assignmentId. 모둠 명단(학번)으로 자기 반·모둠을 찾고,
 * 못 찾으면 반·모둠을 직접 고른다(이 기기에 기억). '우리 모둠 입력'과 '학급 데이터' 두 탭.
 */
export default function DataEntryPage() {
  const { assignmentId } = useParams()
  const navigate = useNavigate()
  const { user, userInfo, userRole } = useAuth()
  const [assignment, setAssignment] = useState(undefined)
  const [tab, setTab] = useState('mine')
  const { sets, placement, me, choose, clearChoice, setPreview } = useMyDataPlacement(assignmentId, user, userInfo, userRole)
  // 교사 미리보기에서 입력까지 해 볼지 — 기본은 보기만(실수로 학생 데이터를 바꾸지 않게)
  const [previewEdit, setPreviewEdit] = useState(false)
  const displayName = me.displayName

  useEffect(() => subscribeAssignment(assignmentId, a => setAssignment(a || null)), [assignmentId])

  const design = assignment?.dataCollection?.design
  const back = () => navigate(`/write/${assignmentId}`)

  if (assignment === undefined || sets === null) {
    return <div className="flex min-h-screen items-center justify-center bg-canvas"><div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>
  }
  if (!assignment || !design) {
    return <Shell onBack={back} title="공동 데이터"><p className="p-10 text-center text-gray-500">이 과제에는 공동 데이터 수집이 없습니다.</p></Shell>
  }
  if (sets.length === 0) {
    return <Shell onBack={back} title={design.title}><p className="p-10 text-center text-gray-500">선생님이 아직 반을 만들지 않았어요. 잠시 후 다시 들어와 주세요.</p></Shell>
  }

  if (!placement) {
    return (
      <Shell onBack={back} title={design.title}>
        <TeamChooser sets={sets} design={design} me={me} onChoose={choose} />
      </Shell>
    )
  }

  const { set, team } = placement
  const teammates = Object.values(set.members || {}).filter(m => m.team === team && !m.missing)
  const isPreview = placement.source === 'preview'
  const teamCount = Number(design.teamCount) || 1

  return (
    <Shell onBack={back} title={design.title}>
      <div className="space-y-3">
        {isPreview && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50 px-4 py-3 text-sm">
            <span className="font-bold text-violet-900">👀 교사 미리보기</span>
            <span className="text-xs text-violet-800">학생에게 보이는 화면을 아무 반·모둠으로 골라 볼 수 있어요.</span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {sets.length > 1 && (
                <select value={set.id} onChange={e => setPreview(e.target.value, 1)} className="rounded-lg border border-violet-300 bg-white px-2 py-1.5 text-sm" aria-label="반 고르기">
                  {sets.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              )}
              <select value={team} onChange={e => setPreview(set.id, Number(e.target.value))} className="rounded-lg border border-violet-300 bg-white px-2 py-1.5 text-sm" aria-label="모둠 고르기">
                {Array.from({ length: teamCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}모둠</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-violet-900" title="켜면 미리보기에서 입력한 값이 실제 학급 데이터에 저장돼요">
                <input type="checkbox" checked={previewEdit} onChange={e => setPreviewEdit(e.target.checked)} />
                입력도 해 보기(실제로 저장됨)
              </label>
            </div>
          </div>
        )}
        <div className="rounded-2xl border border-indigo-100 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-600 px-3 py-1 text-sm font-bold text-white">{set.label} · {team}모둠</span>
            {teammates.length > 0 && <span className="text-xs text-gray-500">{teammates.map(m => m.name).join(', ')}</span>}
            {placement.source === 'choice' && (
              <button onClick={clearChoice} className="ml-auto text-xs text-gray-400 underline">모둠 다시 고르기</button>
            )}
          </div>
          {design.question && <p className="mt-2 text-sm text-gray-700">🔎 {design.question}</p>}
        </div>

        <div className="flex gap-1 border-b border-gray-200">
          {[['mine', '✍ 우리 모둠 입력'], ['class', '📊 학급 데이터']].map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`-mb-px min-h-[44px] border-b-2 px-4 text-sm font-semibold ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'mine'
          ? <TeamEntry set={set} design={design} team={team} assignment={assignment} byName={isPreview ? `${displayName} (교사)` : displayName} readOnly={isPreview && !previewEdit} />
          : <DataTablePanel set={set} design={design} assignment={assignment} myTeam={team} />}
      </div>
    </Shell>
  )
}

function Shell({ title, onBack, children }) {
  const { user } = useAuth()
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-gray-200 bg-white/95 px-3 py-2 backdrop-blur">
        <button onClick={onBack} className="min-h-[44px] rounded-lg px-3 text-sm font-medium text-gray-600 hover:bg-gray-100">← 보고서로</button>
        <h1 className="min-w-0 flex-1 truncate text-base font-bold text-gray-900">📊 {title || '공동 데이터'}</h1>
        <div className="hidden max-w-[45%] sm:block"><AccountSwitcher user={user} align="right" /></div>
      </header>
      <main className="mx-auto max-w-5xl p-3 sm:p-4">{children}</main>
    </div>
  )
}

function TeamChooser({ sets, design, me, onChoose }) {
  const [setId, setSetId] = useState(sets.length === 1 ? sets[0].id : '')
  const hasRoster = sets.some(s => Object.keys(s.members || {}).length > 0)
  const teamCount = Number(design.teamCount) || 1
  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
      <p className="text-sm text-gray-700">
        {hasRoster
          ? <>모둠 명단에서 <b>{me.no} {me.name}</b>을(를) 찾지 못했어요. 반과 모둠을 골라 주세요. (선생님께도 알려 주세요)</>
          : <>우리 반과 모둠을 골라 주세요.</>}
      </p>
      {sets.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {sets.map(s => (
            <button key={s.id} onClick={() => setSetId(s.id)} className={`min-h-[48px] rounded-xl border px-4 text-sm font-semibold ${setId === s.id ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-700'}`}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {setId && (
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: teamCount }, (_, i) => (
            <button key={i} onClick={() => onChoose(setId, i + 1)} className="min-h-[56px] rounded-xl border border-gray-200 text-base font-bold text-gray-800 hover:border-indigo-400 hover:bg-indigo-50">
              {i + 1}모둠
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** 우리 모둠의 측정 칸 — 칸을 벗어나거나 Enter를 누르면 저장한다. */
function TeamEntry({ set, design, team, assignment, byName, readOnly = false }) {
  const [saved, setSaved] = useState(null)
  const [drafts, setDrafts] = useState({}) // {rowId: {sym: 글자}} — 저장 전·저장 실패한 입력
  const [state, setState] = useState({}) // {rowId: 'saving'|'saved'|'error'|'slow'}
  const [errors, setErrors] = useState({}) // {rowId: {sym: 문장}}
  const timers = useRef({})

  useEffect(() => subscribeRows(set.id, rows => rows && setSaved(rows)), [set.id])
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), [])

  const plan = useMemo(() => planRows(design).filter(p => p.team === team), [design, team])
  const compiled = useMemo(() => compileDerived(design), [design])
  const locked = set.status === 'locked' || assignment.status === 'closed' || readOnly

  // 모둠 칸을 맡은 조건(나눠 맡는 변수)별로 묶는다.
  const groups = useMemo(() => {
    const splitSyms = (design.factors || []).filter(f => f.split).map(f => f.symbol)
    const out = []
    for (const p of plan) {
      const key = splitSyms.map(s => p.cond[s]).join('|')
      let g = out.find(x => x.key === key)
      if (!g) { g = { key, title: formatCond(design, p.cond, { only: splitSyms }), rows: [] }; out.push(g) }
      g.rows.push(p)
    }
    return out
  }, [plan, design])

  const allSyms = (design.factors || []).filter(f => !f.split).map(f => f.symbol)

  function inputText(p, m) {
    const d = drafts[p.id]?.[m.symbol]
    if (d !== undefined) return d
    const v = saved?.[p.id]?.values?.[m.symbol]
    return typeof v === 'number' ? String(v) : ''
  }

  function setDraft(p, m, text) {
    setDrafts(prev => ({ ...prev, [p.id]: { ...prev[p.id], [m.symbol]: text } }))
    setErrors(prev => ({ ...prev, [p.id]: { ...prev[p.id], [m.symbol]: null } }))
  }

  async function commit(p, { flag } = {}) {
    if (locked) return
    const row = saved?.[p.id]
    const values = {}
    const errs = {}
    let changed = flag !== undefined
    for (const m of design.measures || []) {
      const text = drafts[p.id]?.[m.symbol]
      const prev = row?.values?.[m.symbol]
      if (text === undefined) { values[m.symbol] = typeof prev === 'number' ? prev : null; continue }
      const { value, error } = parseMeasureInput(m, text)
      if (error) { errs[m.symbol] = error; continue }
      values[m.symbol] = value
      if (value !== (typeof prev === 'number' ? prev : null)) changed = true
    }
    if (Object.keys(errs).length) { setErrors(prev => ({ ...prev, [p.id]: errs })); return }
    if (!changed) {
      setDrafts(prev => { const n = { ...prev }; delete n[p.id]; return n })
      return
    }
    setState(prev => ({ ...prev, [p.id]: 'saving' }))
    clearTimeout(timers.current[p.id])
    timers.current[p.id] = setTimeout(() => setState(prev => (prev[p.id] === 'saving' ? { ...prev, [p.id]: 'slow' } : prev)), 6000)
    try {
      await saveRow(set.id, p, { values, flag: flag !== undefined ? flag : Boolean(row?.flag) }, byName)
      clearTimeout(timers.current[p.id])
      setDrafts(prev => { const n = { ...prev }; delete n[p.id]; return n })
      setState(prev => ({ ...prev, [p.id]: 'saved' }))
    } catch (err) {
      console.error('측정값 저장 실패:', err)
      clearTimeout(timers.current[p.id])
      setState(prev => ({ ...prev, [p.id]: 'error' }))
    }
  }

  if (!saved) return <div className="py-10 text-center text-sm text-gray-400">불러오는 중…</div>

  const doneCount = plan.filter(p => (design.measures || []).every(m => typeof saved[p.id]?.values?.[m.symbol] === 'number')).length

  return (
    <div className="space-y-3">
      {locked && (set.status === 'locked' || assignment.status === 'closed'
        ? <p className="rounded-xl bg-gray-800 px-4 py-2.5 text-sm text-white">🔒 선생님이 데이터 수집을 마감했어요. 값은 볼 수만 있어요.</p>
        : <p className="rounded-xl bg-violet-100 px-4 py-2.5 text-sm text-violet-900">👀 미리보기라 보기만 할 수 있어요. 위에서 '입력도 해 보기'를 켜면 입력할 수 있어요(실제 학급 데이터에 저장돼요).</p>
      )}
      <div className="flex items-center gap-3 px-1">
        <p className="text-sm font-semibold text-gray-800">우리 모둠 {doneCount} / {plan.length}칸 입력</p>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200">
          <div className="h-full bg-indigo-500 transition-all" style={{ width: `${plan.length ? (doneCount / plan.length) * 100 : 0}%` }} />
        </div>
      </div>

      {groups.map(g => (
        <div key={g.key} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {g.title && <p className="border-b border-gray-100 bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-800">맡은 조건: {g.title}</p>}
          <div className="divide-y divide-gray-100">
            {g.rows.map(p => {
              const row = saved[p.id]
              const values = rowValues(design, p, row, compiled)
              const st = state[p.id]
              const dirty = drafts[p.id] && Object.keys(drafts[p.id]).length > 0
              return (
                <div key={p.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${row?.excluded ? 'opacity-50' : ''}`}>
                  <div className="w-36 flex-shrink-0">
                    <p className="text-sm font-semibold text-gray-800">{formatCond(design, p.cond, { only: allSyms }) || '측정'}</p>
                    <p className="text-xs text-gray-400">{p.trial}회째 · T{p.team}-{String(p.seq).padStart(2, '0')}</p>
                  </div>
                  {(design.measures || []).map(m => (
                    <label key={m.symbol} className="flex flex-col">
                      <span className="text-[11px] text-gray-500">{m.label}{m.unit && ` (${m.unit})`}</span>
                      <input
                        inputMode="decimal"
                        value={inputText(p, m)}
                        onChange={e => setDraft(p, m, e.target.value)}
                        onBlur={() => commit(p)}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                        disabled={locked}
                        className={`h-12 w-28 rounded-xl border px-3 text-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:bg-gray-50 ${errors[p.id]?.[m.symbol] ? 'border-red-400' : 'border-gray-300'}`}
                      />
                      {errors[p.id]?.[m.symbol] && <span className="text-[11px] text-red-600">{errors[p.id][m.symbol]}</span>}
                    </label>
                  ))}
                  {(design.derived || []).map(d => (
                    <div key={d.symbol} className="flex flex-col text-indigo-700">
                      <span className="text-[11px] text-indigo-400">{d.label}{d.unit && ` (${d.unit})`}</span>
                      <span className="h-12 min-w-[4rem] pt-2.5 text-lg tabular-nums">{formatNumber(values[d.symbol], d.decimals) || '—'}</span>
                    </div>
                  ))}
                  <label className="flex min-h-[44px] items-center gap-1.5 text-xs text-gray-600" title="실수했거나 이상한 값이면 표시해 두세요">
                    <input
                      type="checkbox"
                      checked={Boolean(row?.flag)}
                      disabled={locked || !row}
                      onChange={e => commit(p, { flag: e.target.checked })}
                      className="h-5 w-5"
                    />
                    이상 표시
                  </label>
                  <SaveBadge state={st} dirty={dirty} row={row} onRetry={() => commit(p)} />
                </div>
              )
            })}
          </div>
        </div>
      ))}
      <p className="px-1 text-[11px] text-gray-400">
        칸을 벗어나거나 Enter를 누르면 저장돼요. 다시 쟀으면 같은 칸의 값을 고치면 됩니다(새 줄을 만들지 않아요). 재지 못한 칸은 비워 두세요(0을 넣지 마세요).
      </p>
    </div>
  )
}

function SaveBadge({ state, dirty, row, onRetry }) {
  if (state === 'saving') return <span className="ml-auto text-xs text-gray-400">저장 중…</span>
  if (state === 'slow') return <span className="ml-auto text-xs text-amber-600">저장이 늦어요 — 연결 확인 중(값은 화면에 남아 있어요)</span>
  if (state === 'error') {
    return (
      <span className="ml-auto flex items-center gap-2 text-xs text-red-600">
        저장 실패
        <button onClick={onRetry} className="min-h-[36px] rounded-lg border border-red-300 px-2.5 font-semibold">다시 저장</button>
      </span>
    )
  }
  if (dirty) return <span className="ml-auto text-xs text-amber-600">저장 전</span>
  if (row?.excluded) return <span className="ml-auto text-xs text-gray-500" title={row.excludeReason}>선생님이 분석에서 제외</span>
  if (row) return <span className="ml-auto text-xs text-emerald-600">✓ 저장됨{row.updatedByName ? ` · ${row.updatedByName}` : ''}</span>
  return <span className="ml-auto text-xs text-gray-300">미입력</span>
}

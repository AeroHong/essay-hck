import React, { useEffect, useMemo, useState } from 'react'
import { subscribeRows, setRowExcluded, updateDataSet } from '../../services/dataSets.js'
import {
  planRows, compileDerived, rowValues, isRowComplete, formatNumber, buildExportTable, tableToCsv,
  safeFileName, STATUS_LABELS
} from '../../utils/dataCollection.js'
import { tableToXlsxBlob, downloadBlob } from '../../utils/spreadsheetFile.js'

const STATUS_STYLE = {
  valid: 'bg-emerald-50 text-emerald-700',
  check: 'bg-amber-50 text-amber-700',
  excluded: 'bg-gray-100 text-gray-500 line-through',
  missing: 'bg-white text-gray-300'
}
const STATUS_SHORT = { valid: '유효', check: '검토', excluded: '제외', missing: '미입력' }

function rowStatus(design, saved) {
  if (saved?.excluded) return 'excluded'
  if (!isRowComplete(design, saved)) return 'missing'
  return saved?.flag ? 'check' : 'valid'
}

/**
 * 학급 데이터표 — 교사 관리 화면과 학생 화면(입력 화면의 '학급 데이터' 탭, 보고서의 공동 데이터 섹션)이 같이 쓴다.
 * teacher면 입력자·분석 제외·수집 마감 조작이 더 보인다. 학생 화면에는 이름을 보이지 않는다.
 * @param {{set, design, assignment, teacher?:boolean, myTeam?:number, compact?:boolean}} props
 */
export default function DataTablePanel({ set, design, assignment, teacher = false, myTeam = null, compact = false }) {
  const [saved, setSaved] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [teamFilter, setTeamFilter] = useState('')
  const [factorFilter, setFactorFilter] = useState({})
  const [statusFilter, setStatusFilter] = useState('')
  const [includeExcluded, setIncludeExcluded] = useState(true)
  const [busy, setBusy] = useState('')

  useEffect(() => subscribeRows(set.id, (rows, err) => {
    if (err) { setLoadError(true); return }
    setLoadError(false)
    setSaved(rows)
  }), [set.id])

  const plan = useMemo(() => planRows(design), [design])
  const compiled = useMemo(() => compileDerived(design), [design])

  const progress = useMemo(() => {
    if (!saved) return null
    const teams = Array.from({ length: Number(design.teamCount) || 1 }, (_, i) => ({ team: i + 1, done: 0, total: 0, check: 0 }))
    let done = 0
    let excluded = 0
    for (const p of plan) {
      const t = teams[p.team - 1]
      t.total += 1
      const st = rowStatus(design, saved[p.id])
      if (st !== 'missing') { t.done += 1; done += 1 }
      if (st === 'check') t.check += 1
      if (st === 'excluded') excluded += 1
    }
    return { teams, done, total: plan.length, excluded }
  }, [saved, plan, design])

  const visible = useMemo(() => {
    if (!saved) return []
    return plan.filter(p => {
      if (teamFilter && p.team !== Number(teamFilter)) return false
      for (const [sym, v] of Object.entries(factorFilter)) if (v !== '' && String(p.cond[sym]) !== v) return false
      if (statusFilter && rowStatus(design, saved[p.id]) !== statusFilter) return false
      return true
    })
  }, [saved, plan, teamFilter, factorFilter, statusFilter, design])

  const locked = set.status === 'locked'

  async function download(kind) {
    setBusy(kind)
    try {
      const table = buildExportTable(design, plan, saved || {}, { includeExcluded })
      const base = safeFileName(`${design.title || assignment?.title || '공동데이터'}-${set.label}${includeExcluded ? '' : '-분석포함행만'}`)
      if (kind === 'csv') {
        downloadBlob(new Blob([tableToCsv(table)], { type: 'text/csv;charset=utf-8' }), `${base}.csv`)
      } else {
        const counts = table.rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {})
        const info = [
          ['실험', design.title || ''],
          ['탐구 질문', design.question || ''],
          ['반', set.label],
          ['상태', locked ? '수집 마감(확정)' : '수집 중(값이 바뀔 수 있음)'],
          ['내려받은 시각', new Date().toLocaleString('ko-KR')],
          ['계획 행 수', plan.length],
          ['파일에 든 행 수', table.rows.length],
          ['미입력 행 수(파일에 없음)', plan.length - (progress?.done || 0)],
          ['범위', includeExcluded ? '입력된 모든 행(status 열로 분석 제외 표시)' : '분석 포함 행만(교사가 제외한 행 뺌)'],
          ['상태별 행 수', Object.entries(counts).map(([k, v]) => `${STATUS_LABELS[k]} ${v}`).join(', ')],
          ['반복', `조건마다 ${design.trials}회`],
          ['개인 정보', '이름·계정은 들어 있지 않습니다(모둠 번호와 측정값만)']
        ]
        downloadBlob(await tableToXlsxBlob(table, info), `${base}.xlsx`)
      }
    } catch (err) {
      console.error('내려받기 실패:', err)
      alert('파일을 만들지 못했어요. 다시 시도해 주세요.')
    } finally {
      setBusy('')
    }
  }

  async function toggleExclude(p) {
    const row = saved?.[p.id]
    if (!row) return
    if (row.excluded) {
      await setRowExcluded(set.id, p.id, false)
      return
    }
    const reason = window.prompt(`T${p.team}-${String(p.seq).padStart(2, '0')}을 분석에서 제외합니다. 사유를 적어 주세요.`, '')
    if (reason === null) return
    await setRowExcluded(set.id, p.id, true, reason)
  }

  async function toggleLock() {
    if (!locked && progress && progress.done < progress.total &&
      !window.confirm(`아직 ${progress.total - progress.done}행이 비어 있습니다. 그래도 수집을 마감할까요? (빈 행은 '미입력'으로 남고, 다시 열 수 있어요)`)) return
    if (locked && !window.confirm('수집을 다시 열까요? 학생이 값을 다시 고칠 수 있게 됩니다.')) return
    await updateDataSet(set.id, { status: locked ? 'collecting' : 'locked' })
  }

  if (loadError) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">데이터를 불러오지 못했습니다. 새로고침해 주세요.</p>
  if (!saved) return <div className="py-10 text-center text-sm text-gray-400">불러오는 중…</div>

  const vars = [...(design.factors || []), ...(design.measures || []), ...(design.derived || [])]
  const measureSyms = new Set((design.measures || []).map(m => m.symbol))
  const derivedSyms = new Set((design.derived || []).map(m => m.symbol))

  return (
    <div className="space-y-3">
      {/* 진행 현황 */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold text-gray-900">
            {set.label} · 입력 {progress.done} / {progress.total}행
            {progress.excluded > 0 && <span className="ml-2 text-xs font-normal text-gray-500">(분석 제외 {progress.excluded})</span>}
          </p>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${locked ? 'bg-gray-800 text-white' : 'bg-emerald-100 text-emerald-700'}`}>
            {locked ? '🔒 수집 마감' : '● 수집 중'}
          </span>
          {teacher && (
            <button onClick={toggleLock} className="ml-auto rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
              {locked ? '🔓 수집 다시 열기' : '🔒 수집 마감(확정)'}
            </button>
          )}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-gray-100">
          <div className="h-full bg-indigo-500 transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
          {progress.teams.map(t => (
            <button
              key={t.team}
              onClick={() => setTeamFilter(teamFilter === String(t.team) ? '' : String(t.team))}
              className={`rounded-lg border px-2 py-1.5 text-left text-xs ${teamFilter === String(t.team) ? 'border-indigo-500 bg-indigo-50' : myTeam === t.team ? 'border-indigo-300' : 'border-gray-200'} ${t.done === t.total && t.total ? 'bg-emerald-50' : ''}`}
              title="누르면 이 모둠만 보기"
            >
              <span className="block font-semibold text-gray-800">{t.team}모둠{myTeam === t.team && ' (우리)'}</span>
              <span className="text-gray-500">{t.done}/{t.total}{t.check > 0 && <span className="text-amber-600"> · 검토 {t.check}</span>}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 필터 + 내려받기 */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-xs">
        <select value={teamFilter} onChange={e => setTeamFilter(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
          <option value="">모든 모둠</option>
          {progress.teams.map(t => <option key={t.team} value={t.team}>{t.team}모둠</option>)}
        </select>
        {(design.factors || []).map(f => (
          <select
            key={f.symbol}
            value={factorFilter[f.symbol] ?? ''}
            onChange={e => setFactorFilter(prev => ({ ...prev, [f.symbol]: e.target.value }))}
            className="rounded border border-gray-200 px-1.5 py-1"
          >
            <option value="">{f.label}: 전체</option>
            {f.levels.map(l => <option key={String(l)} value={String(l)}>{f.label} {l}{f.unit ? ` ${f.unit}` : ''}</option>)}
          </select>
        ))}
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
          <option value="">모든 상태</option>
          {Object.entries(STATUS_SHORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <span className="text-gray-400">{visible.length}행</span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-gray-600" title="끄면 교사가 분석에서 제외한 행을 파일에서 뺍니다">
            <input type="checkbox" checked={includeExcluded} onChange={e => setIncludeExcluded(e.target.checked)} />
            제외 행도 넣기
          </label>
          <button onClick={() => download('csv')} disabled={Boolean(busy)} className="rounded-lg border border-gray-300 px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40">
            {busy === 'csv' ? '만드는 중…' : '⬇ CSV'}
          </button>
          <button onClick={() => download('xlsx')} disabled={Boolean(busy)} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
            {busy === 'xlsx' ? '만드는 중…' : '⬇ 엑셀(XLSX)'}
          </button>
        </div>
      </div>
      {!locked && !compact && (
        <p className="px-1 text-[11px] text-gray-400">수집 중에는 값이 계속 바뀝니다. 분석용 파일은 선생님이 수집을 마감한 뒤 내려받는 것을 권해요. 파일에는 이름·계정 없이 모둠 번호와 측정값만 들어 있어요.</p>
      )}

      {/* 데이터표 */}
      <div className={`overflow-auto rounded-2xl border border-gray-200 bg-white ${compact ? 'max-h-[60vh]' : 'max-h-[70vh]'}`}>
        <table className="w-full border-collapse text-xs tabular-nums">
          <thead className="sticky top-0 z-10 bg-gray-50 text-gray-600">
            <tr>
              <th className="border-b border-gray-200 px-2 py-2 text-left font-semibold">행</th>
              <th className="border-b border-gray-200 px-2 py-2 font-semibold">반복</th>
              {vars.map(v => (
                <th key={v.symbol} className={`border-b border-gray-200 px-2 py-2 font-semibold ${derivedSyms.has(v.symbol) ? 'text-indigo-700' : measureSyms.has(v.symbol) ? 'text-gray-900' : ''}`}>
                  {v.label}{v.unit && <span className="font-normal text-gray-400"> ({v.unit})</span>}
                </th>
              ))}
              <th className="border-b border-gray-200 px-2 py-2 font-semibold">상태</th>
              {teacher && <th className="border-b border-gray-200 px-2 py-2 text-left font-semibold">입력</th>}
              {teacher && <th className="border-b border-gray-200 px-2 py-2 font-semibold">분석</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map(p => {
              const row = saved[p.id]
              const st = rowStatus(design, row)
              const values = rowValues(design, p, row, compiled)
              return (
                <tr key={p.id} className={`border-b border-gray-100 ${myTeam === p.team ? 'bg-indigo-50/40' : ''}`}>
                  <td className="whitespace-nowrap px-2 py-1.5 font-medium text-gray-700">T{p.team}-{String(p.seq).padStart(2, '0')}</td>
                  <td className="px-2 py-1.5 text-center text-gray-500">{p.trial}</td>
                  {vars.map(v => {
                    const isFactor = !measureSyms.has(v.symbol) && !derivedSyms.has(v.symbol)
                    const val = isFactor ? (row?.cond?.[v.symbol] ?? p.cond[v.symbol]) : values[v.symbol]
                    return (
                      <td key={v.symbol} className={`px-2 py-1.5 text-center ${derivedSyms.has(v.symbol) ? 'text-indigo-700' : isFactor ? 'text-gray-500' : 'font-semibold text-gray-900'}`}>
                        {isFactor ? String(val ?? '') : formatNumber(val, v.decimals)}
                      </td>
                    )
                  })}
                  <td className="px-2 py-1.5 text-center">
                    <span className={`rounded px-1.5 py-0.5 text-[11px] ${STATUS_STYLE[st]}`} title={row?.excludeReason ? `제외 사유: ${row.excludeReason}` : undefined}>
                      {STATUS_SHORT[st]}
                    </span>
                  </td>
                  {teacher && (
                    <td className="whitespace-nowrap px-2 py-1.5 text-[11px] text-gray-400" title={row?.updatedAt?.toDate?.().toLocaleString('ko-KR')}>
                      {row?.updatedByName || ''}
                    </td>
                  )}
                  {teacher && (
                    <td className="px-2 py-1.5 text-center">
                      {row && isRowComplete(design, row) && (
                        <button onClick={() => toggleExclude(p)} className="text-[11px] text-gray-400 underline hover:text-indigo-700" title={row.excludeReason || ''}>
                          {row.excluded ? '포함하기' : '제외'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

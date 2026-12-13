import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import AppHeader from '../../components/brand/AppHeader.jsx'
import { getAssignment } from '../../services/essay.js'
import { getTemplate } from '../../services/reportTemplates.js'
import { currentSnapshot, deleteRound, getCurrentRound, listRounds, restoreRound, startNewRound } from '../../services/gradingRounds.js'
import { compareRounds, correlation, snapshotStats } from '../../utils/gradingRounds.js'
import { gradableSections, maxTotal, normalizeRubric, RUBRIC_MODES } from '../../utils/grading.js'
import { resolveStudentIdentity } from '../../utils/studentIdentity.js'

// 채점 회차 — 지금 채점을 n차로 보관하고 빈 상태로 다시 채점(블라인드 재채점), 회차끼리 비교, 지난 회차로 되돌리기.
// '지금 점수'가 늘 확정 점수다(대시보드·성적표·나이스·Classroom·메일은 지금 점수를 쓴다).

const CURRENT = 'current'
const fmtDate = t => (t?.toDate ? t.toDate().toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

function RubricSummary({ rubric }) {
  const r = normalizeRubric(rubric)
  const items = r.mode === 'criteria' ? r.criteria : r.mode === 'deductions' ? r.deductions : r.mode === 'levels' ? r.levels : []
  return (
    <div className="text-xs text-slate-600">
      <span className="font-medium text-slate-500">{RUBRIC_MODES[r.mode]?.label || r.mode}</span>
      {items.length > 0 && (
        <ul className="mt-0.5 list-disc pl-4">
          {items.map((it, i) => <li key={it.id || i}>{it.text} <span className="text-slate-400">({r.mode === 'deductions' ? '−' : ''}{it.points}점)</span></li>)}
        </ul>
      )}
      {r.aiNote && <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-slate-400">모범답안·메모: {r.aiNote}</p>}
    </div>
  )
}

export default function GradingRoundsPage() {
  const { assignmentId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [assignment, setAssignment] = useState(null)
  const [template, setTemplate] = useState(null)
  const [rounds, setRounds] = useState(null)
  const [current, setCurrent] = useState(null) // {n}
  const [now, setNow] = useState(null) // 지금 채점 보관본 모양
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [starting, setStarting] = useState(false)
  const [hideScores, setHideScores] = useState(true)
  const [useSetRubrics, setUseSetRubrics] = useState(true)
  const [pick, setPick] = useState({ a: null, b: CURRENT })
  const [openRow, setOpenRow] = useState(null)
  const [openRubric, setOpenRubric] = useState(null)

  async function reload(a = assignment, tpl = template) {
    const [rs, cur, snap] = await Promise.all([listRounds(a.id), getCurrentRound(a.id), currentSnapshot(a, tpl)])
    setRounds(rs)
    setCurrent(cur)
    setNow(snap)
    setPick(p => ({ a: p.a && rs.some(r => r.id === p.a) ? p.a : rs.at(-1)?.id || null, b: p.b }))
  }

  useEffect(() => {
    if (!user) return
    ;(async () => {
      try {
        const a = await getAssignment(assignmentId)
        if (!a || a.createdBy !== user.uid) throw new Error('이 배정의 채점 회차를 볼 수 없습니다.')
        const tpl = a.templateId ? await getTemplate(a.templateId) : null
        setAssignment(a)
        setTemplate(tpl)
        await reload(a, tpl)
      } catch (err) {
        console.error('채점 회차 불러오기 실패:', err)
        setError(err.message || '불러오지 못했습니다.')
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentId, user])

  const scoresOf = id => (id === CURRENT ? now : rounds?.find(r => r.id === id)?.scores)
  const labelOf = id => (id === CURRENT ? `지금(${current?.n || 1}차)` : rounds?.find(r => r.id === id)?.label || '')
  const rows = useMemo(() => {
    if (!assignment || !rounds || !now || !pick.a || !pick.b) return null
    return compareRounds(scoresOf(pick.a), scoresOf(pick.b), assignment, template)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignment, template, rounds, now, pick])
  const statsA = pick.a && rounds && now ? snapshotStats(scoresOf(pick.a), assignment, template) : null
  const statsB = pick.b && rounds && now ? snapshotStats(scoresOf(pick.b), assignment, template) : null
  const r = rows ? correlation(rows) : null
  const nowStats = now ? snapshotStats(now, assignment, template) : null

  async function run(label, fn) {
    setBusy(label)
    setError('')
    try {
      await fn()
    } catch (err) {
      console.error(label, err)
      setError(`${label} 실패: ${err.message || err.code}`)
    } finally {
      setBusy('')
    }
  }

  function doStart() {
    run('새 회차 시작', async () => {
      const n = await startNewRound(assignment, template, { hideScores, useSetRubrics: ownCount > 0 && useSetRubrics })
      setStarting(false)
      await reload()
      if (window.confirm(`${n}차 채점을 시작했습니다. 채점 화면으로 갈까요?`)) navigate(`/admin/assignments/${assignmentId}/grade`)
    })
  }

  function doRestore(round) {
    if (!window.confirm(`지금 점수를 ${round.label}(으)로 되돌릴까요?\n\n지금 채점은 먼저 새 회차로 보관하므로 다시 되돌릴 수 있습니다. ${round.label} 때 이 배정에서 따로 고친 기준도 함께 돌아옵니다. 문항 세트 기준(모범답안)은 다른 배정도 쓰므로 그대로 두며, 그때 내용은 '그때 기준'에서 볼 수 있어요.`)) return
    run('되돌리기', async () => { await restoreRound(assignment, template, round); await reload() })
  }

  function doDelete(round) {
    const after = rounds.length // 지운 뒤 지금 회차 번호 = 남은 회차 수 + 1
    if (!window.confirm(`${round.label} 보관본을 지울까요? 되살릴 수 없습니다.\n\n지금 점수는 바뀌지 않습니다. 남은 회차는 1차부터 다시 번호를 매기고, 지금 채점은 ${after}차가 됩니다.`)) return
    run('회차 지우기', async () => { await deleteRound(assignment, round.id); await reload() })
  }

  if (error && (!assignment || !rounds || !current || !now)) { // 불러오기 실패 — 돌기만 하지 않게 이유를 보여 준다
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-600">{error}</p>
        <button onClick={() => navigate('/admin')} className="text-sm text-indigo-600 underline">홈으로</button>
      </div>
    )
  }

  const max = template ? maxTotal(template) : 0
  const ownCount = Object.keys(current?.rubrics || {}).length // 이 배정에서 따로 고친 기준 수
  const secs = template ? gradableSections(template) : []
  const options = [...(rounds || []).map(x => ({ id: x.id, label: x.label })), { id: CURRENT, label: `지금(${current?.n || 1}차)` }]

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader title="채점 회차" subtitle={assignment?.title || ''} onBack={() => navigate(`/admin/assignments/${assignmentId}/grade`)}>
        {busy && <span className="text-sm text-slate-500">{busy} 중…</span>}
        <button onClick={() => navigate(`/admin/assignments/${assignmentId}/grade`)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">✏️ 채점 화면</button>
      </AppHeader>

      {!rounds || !current || !now ? (
        <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-brand" /></div>
      ) : (
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
          {error && <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-lg font-extrabold text-slate-900">지금 {current.n}차 채점</p>
                <p className="text-sm text-slate-500">채점한 학생 {nowStats.graded}명 · 평균 {nowStats.average ?? '—'}{max ? ` / ${max}점` : ''} — 이 점수가 대시보드·성적표·나이스·Classroom에 쓰입니다.</p>
              </div>
              {!starting && (
                <button disabled={!!busy} onClick={() => setStarting(true)} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">
                  🔁 {current.n + 1}차 채점 시작
                </button>
              )}
            </div>
            {starting && (
              <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950">
                <p className="font-semibold">{current.n + 1}차 채점을 빈 상태로 시작합니다</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  <li>지금 점수(문항 점수·고른 기준·채점 이유·총점)와 채점 기준을 <b>{current.n}차</b>로 보관합니다.</li>
                  <li>모든 학생의 점수를 비우고 처음부터 다시 채점합니다(1차 점수는 채점 화면에 보이지 않아요).</li>
                  <li>지금 채점 기준(문항 세트 기준과 이 배정에서 고친 기준)도 {current.n}차에 함께 보관합니다. 미참여 점수는 그대로입니다.</li>
                  <li><b>모범답안·채점 방법을 문항 세트에서 고칠 거라면, {current.n + 1}차를 먼저 시작한 뒤에 고치세요</b> — 그래야 {current.n}차 기준이 고치기 전 그대로 보관됩니다. 고친 뒤에는 채점 화면을 새로고침하세요.</li>
                  <li>언제든 이 화면에서 {current.n}차와 비교하거나 {current.n}차로 되돌릴 수 있습니다.</li>
                </ul>
                {ownCount > 0 && (
                  <label className="mt-3 flex items-start gap-2 font-medium">
                    <input type="checkbox" className="mt-1" checked={useSetRubrics} onChange={e => setUseSetRubrics(e.target.checked)} />
                    <span>이 배정에서 따로 고친 기준 {ownCount}개를 비우고 <b>문항 세트 기준</b>으로 채점
                      <span className="block text-xs font-normal text-indigo-800/80">따로 고친 기준이 있으면 문항 세트를 고쳐도 이 배정에는 예전 기준이 보입니다. 비운 기준은 {current.n}차 보관본에 남아 되돌리면 돌아옵니다.</span>
                    </span>
                  </label>
                )}
                <label className="mt-3 flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={hideScores} onChange={e => setHideScores(e.target.checked)} />
                  재채점하는 동안 학생 화면의 점수 비공개(채점을 마친 뒤 대시보드에서 다시 공개)
                </label>
                <div className="mt-3 flex justify-end gap-2">
                  <button onClick={() => setStarting(false)} className="rounded-xl px-4 py-2 text-slate-600 hover:bg-white">취소</button>
                  <button disabled={!!busy} onClick={doStart} className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">
                    {current.n}차 보관하고 {current.n + 1}차 시작
                  </button>
                </div>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-sm font-bold text-slate-700">보관한 회차 {rounds.length}개</h2>
            {rounds.length === 0 ? (
              <p className="rounded-2xl border-2 border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">아직 보관한 회차가 없습니다. 새 회차를 시작하면 지금 채점이 1차로 보관됩니다.</p>
            ) : (
              <div className="space-y-2">
                {rounds.map(x => {
                  const st = snapshotStats(x.scores, assignment, template)
                  const rub = { ...(x.baseRubrics || {}), ...(x.rubrics || {}) }
                  return (
                    <div key={x.id} className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">{x.label}</span>
                        <span className="text-sm text-slate-600">{fmtDate(x.createdAt)} 보관 · 채점 {st.graded}명 · 평균 {st.average ?? '—'}{max ? ` / ${max}` : ''}</span>
                        {x.reason && <span className="text-xs text-slate-400">({x.reason})</span>}
                        <div className="ml-auto flex gap-1.5">
                          <button onClick={() => setOpenRubric(openRubric === x.id ? null : x.id)} className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100">{openRubric === x.id ? '기준 접기' : '그때 기준'}</button>
                          <button onClick={() => setPick({ a: x.id, b: CURRENT })} className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50">지금과 비교</button>
                          <button disabled={!!busy} onClick={() => doRestore(x)} className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40">이 회차로 되돌리기</button>
                          <button disabled={!!busy} onClick={() => doDelete(x)} className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40">지우기</button>
                        </div>
                      </div>
                      {openRubric === x.id && (
                        <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
                          {secs.map(s => (
                            <div key={s.id} className="rounded-lg bg-slate-50 p-2">
                              <p className="text-xs font-semibold text-slate-700">{s.heading || s.groupLabel} <span className="font-normal text-slate-400">{s.maxScore}점</span></p>
                              {rub[s.id] ? <RubricSummary rubric={rub[s.id]} /> : <p className="text-xs text-slate-400">기준 없음</p>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {rounds.length > 0 && rows && (
            <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <h2 className="mr-2 font-bold text-slate-800">회차 비교</h2>
                <select value={pick.a || ''} onChange={e => setPick(p => ({ ...p, a: e.target.value }))} className="rounded-lg border border-slate-300 px-2 py-1">
                  {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <span className="text-slate-400">→</span>
                <select value={pick.b || ''} onChange={e => setPick(p => ({ ...p, b: e.target.value }))} className="rounded-lg border border-slate-300 px-2 py-1">
                  {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  [`${labelOf(pick.a)} 평균`, statsA?.average ?? '—', `채점 ${statsA?.graded ?? 0}명`],
                  [`${labelOf(pick.b)} 평균`, statsB?.average ?? '—', `채점 ${statsB?.graded ?? 0}명`],
                  ['평균 차이', statsA?.average != null && statsB?.average != null ? Math.round((statsB.average - statsA.average) * 100) / 100 : '—', '뒤 − 앞'],
                  ['순위 일치도', r ?? '—', '상관계수(1에 가까울수록 같은 순서)']
                ].map(([k, v, note]) => (
                  <div key={k} className="rounded-xl bg-slate-50 px-3 py-2">
                    <p className="text-[11px] text-slate-500">{k}</p>
                    <p className="text-xl font-extrabold text-slate-900">{v}</p>
                    <p className="text-[10px] text-slate-400">{note}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-slate-500">점수 차이가 큰 학생부터 보여요. 줄을 누르면 문항별 점수가 펼쳐집니다.</p>
              <table className="mt-2 w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">학생</th>
                    <th className="px-3 py-2 text-center">{labelOf(pick.a)}</th>
                    <th className="px-3 py-2 text-center">{labelOf(pick.b)}</th>
                    <th className="px-3 py-2 text-center">차이</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(row => {
                    const who = resolveStudentIdentity(row.name || row.email)
                    const tone = row.diff == null ? 'text-slate-300' : row.diff > 0 ? 'text-emerald-700' : row.diff < 0 ? 'text-red-600' : 'text-slate-400'
                    return (
                      <React.Fragment key={row.id}>
                        <tr onClick={() => setOpenRow(openRow === row.id ? null : row.id)} className="cursor-pointer hover:bg-slate-50">
                          <td className="whitespace-nowrap px-3 py-2"><span className="mr-2 font-mono text-xs text-slate-400">{who.studentNo}</span>{who.name}</td>
                          <td className="px-3 py-2 text-center">{row.a ?? <span className="text-xs text-slate-300">채점 전</span>}</td>
                          <td className="px-3 py-2 text-center font-semibold">{row.b ?? <span className="text-xs font-normal text-slate-300">채점 전</span>}</td>
                          <td className={`px-3 py-2 text-center font-bold ${tone}`}>{row.diff == null ? '—' : row.diff > 0 ? `+${row.diff}` : row.diff}</td>
                        </tr>
                        {openRow === row.id && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={4} className="px-3 py-2">
                              <div className="flex flex-wrap gap-2">
                                {row.sections.map(s => (
                                  <span key={s.id} className={`rounded-lg bg-white px-2 py-1 text-xs ring-1 ${s.a !== s.b ? 'ring-amber-300' : 'ring-slate-200'}`}>
                                    {s.heading}: {s.a ?? '—'} → <b>{s.b ?? '—'}</b>
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )}
        </main>
      )}
    </div>
  )
}

import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import AppHeader from '../../components/brand/AppHeader.jsx'
import { getClass, loadGradebookColumns } from '../../services/classes.js'
import { listAssignments, getAssignmentClassrooms } from '../../services/essay.js'
import { assignmentsOfClass } from '../../utils/classRoster.js'
import { buildGradebook, gradebookSheet, sortRows, classSummaries, CELL, CELL_LABEL } from '../../utils/gradebook.js'
import { sheetsToXlsxBlob, downloadBlob } from '../../utils/spreadsheetFile.js'
import NeisFillDialog from '../../components/grading/NeisFillDialog.jsx'

// 반별 성적표 — 반 명단 학생 × 그 반이 들어간 채점 배정. 배정은 여러 반을 묶어 채점해도 여기서는 고른 반 학생만 나온다.
// 칸 점수는 대시보드·Classroom 점수와 같은 기준(다 채점한 답안의 기본점수 반영 총점, 없으면 미참여 점수).
// /admin/classes/:classId/grades — 한 반, /admin/gradebook?classes=a,b — 여러 반 합쳐 보기(반 칸·반별 요약·해당 없음).

const hiddenKey = ids => `essay-gradebook-hidden:${ids.join(',')}`
const readHidden = ids => {
  try { return JSON.parse(localStorage.getItem(hiddenKey(ids)) || '[]') } catch { return [] }
}

function Cell({ cell }) {
  if (cell.state === CELL.done) return <span className="font-semibold text-slate-900">{cell.score}</span>
  if (cell.state === CELL.absentScored) {
    return <span className="whitespace-nowrap font-semibold text-slate-900">{cell.score}<span className="ml-1 rounded bg-orange-50 px-1 text-[10px] font-medium text-orange-600">미참여</span></span>
  }
  if (cell.state === CELL.partial) {
    return <span className="text-xs text-amber-600" title="제출했지만 채점이 덜 됐어요">채점 중{cell.score != null ? ` (${cell.score})` : ''}</span>
  }
  if (cell.state === CELL.draft) return <span className="text-xs text-slate-400" title="답안을 쓰다가 제출하지 않았어요">미제출</span>
  if (cell.state === CELL.na) return <span className="text-xs text-slate-300" title="이 학생 반에는 내지 않은 배정">·</span>
  return <span className="text-xs text-red-400">{CELL_LABEL.absent}</span>
}

function SortHead({ label, sortKey, sort, setSort, className = '', children }) {
  const active = sort.key === sortKey
  const next = () => setSort(active ? { key: sortKey, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: sortKey, dir: typeof sortKey === 'number' || sortKey === 'total' || sortKey === 'percent' ? 'desc' : 'asc' })
  return (
    <th className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={next} className={`inline-flex items-center gap-0.5 hover:text-indigo-700 ${active ? 'text-indigo-700' : ''}`} title="눌러서 정렬">
        {label}
        <span className="text-[10px]">{active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </button>
      {children}
    </th>
  )
}

export default function ClassGradebookPage() {
  const { classId } = useParams()
  const [searchParams] = useSearchParams()
  const ids = useMemo(() => (classId ? [classId] : (searchParams.get('classes') || '').split(',').filter(Boolean)), [classId, searchParams])
  const multi = ids.length > 1
  const navigate = useNavigate()
  const { user } = useAuth()
  const [classes, setClasses] = useState(null)
  const [columns, setColumns] = useState(null)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(() => readHidden(ids))
  const [sort, setSort] = useState({ key: 'studentNo', dir: 'asc' })
  const [exporting, setExporting] = useState(false)
  const [neisOpen, setNeisOpen] = useState(false)

  useEffect(() => {
    if (!user || !ids.length) return
    let alive = true
    ;(async () => {
      try {
        const cls = await Promise.all(ids.map(getClass))
        if (cls.some(c => !c)) throw new Error('반을 찾을 수 없습니다.')
        const all = await listAssignments(user.uid)
        const linked = all.filter(a => cls.some(c => assignmentsOfClass(c, [a], getAssignmentClassrooms).length))
        const cols = (await loadGradebookColumns(user.uid, linked))
          .map(c => ({ ...c, courseIds: getAssignmentClassrooms(c.assignment).map(x => x.courseId) }))
        if (!alive) return
        setClasses(cls)
        setColumns(cols)
      } catch (err) {
        console.error('성적표 불러오기 실패:', err)
        if (alive) setError(`성적표를 불러오지 못했습니다: ${err.message || err.code}`)
      }
    })()
    return () => { alive = false }
  }, [ids, user])

  // 학생 — 한 반이면 그 반 명단, 여러 반이면 합치고 반 이름·수업을 붙인다(두 반에 다 있으면 앞 반)
  const members = useMemo(() => {
    if (!classes) return null
    if (!multi) return classes[0].members || {}
    const out = {}
    for (const c of classes) {
      for (const [email, m] of Object.entries(c.members || {})) {
        if (!out[email]) out[email] = { ...m, className: c.name, courseId: c.courseId }
      }
    }
    return out
  }, [classes, multi])

  const shown = useMemo(() => (columns || []).filter(c => !hidden.includes(c.assignment.id)), [columns, hidden])
  const book = useMemo(() => (members && columns ? buildGradebook({ members, columns: shown }) : null), [members, columns, shown])
  // 나이스 양식은 성적에서 뺀 배정도 고를 수 있게 전체로
  const fullBook = useMemo(() => (members && columns ? buildGradebook({ members, columns }) : null), [members, columns])
  const allCols = fullBook?.columns || []
  const rows = useMemo(() => (book ? sortRows(book.rows, sort.key, sort.dir) : []), [book, sort])
  const summaries = useMemo(() => (multi && book ? classSummaries(book.rows) : []), [multi, book])

  // 열을 빼고 넣으면 열 번호가 바뀌므로 배정 열로 정렬 중이었다면 학번 순으로 되돌린다
  function toggleColumn(id) {
    if (typeof sort.key === 'number') setSort({ key: 'studentNo', dir: 'asc' })
    setHidden(h => {
      const next = h.includes(id) ? h.filter(x => x !== id) : [...h, id]
      try { localStorage.setItem(hiddenKey(ids), JSON.stringify(next)) } catch { /* 이번 화면에서만 */ }
      return next
    })
  }

  const title = classes ? (multi ? `합산 성적표 · ${classes.map(c => c.name).join(' + ')}` : `${classes[0].name} 성적표`) : '성적표'

  async function exportXlsx() {
    setExporting(true)
    try {
      const info = [['배정', '만점', '상태', '만든 날'], ...book.columns.map(c => [c.title, c.max, c.closed ? '마감' : '진행 중', c.at ? new Date(c.at).toLocaleDateString('ko-KR') : ''])]
      const sheet = gradebookSheet(book, rows)
      const sheets = [
        { name: '성적표', rows: sheet, widths: [...(multi ? [14] : []), 9, 10, 26, ...book.columns.map(() => 14), 8, 10, 10, 12] },
        { name: '배정', rows: info, widths: [40, 8, 10, 14] }
      ]
      if (multi) sheets.push({ name: '반별 요약', rows: [['반', '인원', '평균 백분율(%)', '점수 빈칸'], ...summaries.map(s => [s.className, s.count, s.avgPercent ?? '', s.pending])], widths: [24, 8, 14, 10] })
      const blob = await sheetsToXlsxBlob(sheets)
      const d = new Date()
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      downloadBlob(blob, `${multi ? classes.map(c => c.name).join('+') + ' 합산' : classes[0].name} 성적표 ${stamp}.xlsx`)
    } finally {
      setExporting(false)
    }
  }

  if (error || !ids.length) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-600">{error || '고른 반이 없습니다.'}</p>
        <button onClick={() => navigate('/admin/classes')} className="text-sm text-indigo-600 underline">반 관리로</button>
      </div>
    )
  }

  const pendingTotal = book ? book.rows.reduce((n, r) => n + r.pending, 0) : 0
  const thBase = 'px-3 py-2 font-semibold'

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        title={title}
        subtitle={classes ? `${[...new Set(classes.map(c => `${c.year}학년도 ${c.term || ''}`.trim()))].join(', ')} · ${Object.keys(members || {}).length}명` : ''}
        onBack={() => navigate('/admin/classes')}
      >
        <button disabled={!fullBook || !allCols.length} onClick={() => setNeisOpen(true)}
          className="rounded-xl border border-emerald-300 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
          🏫 나이스 양식 채우기
        </button>
        <button disabled={!book || !book.columns.length || exporting} onClick={exportXlsx}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
          {exporting ? '만드는 중…' : '⬇ 엑셀로 받기'}
        </button>
      </AppHeader>

      <main className="w-full flex-1 space-y-4 px-4 py-6 sm:px-6">
        {!book ? (
          <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-brand" /></div>
        ) : allCols.length === 0 ? (
          <div className="mx-auto max-w-xl rounded-3xl border-2 border-dashed border-slate-300 py-16 text-center">
            <div className="text-4xl">📊</div>
            <div className="mt-3 font-bold text-slate-800">고른 반이 들어간 채점 배정이 아직 없습니다</div>
            <p className="mt-1 text-sm text-slate-500">배정을 반의 Classroom 수업에 게시하고 채점을 켜면 여기에 모입니다.</p>
          </div>
        ) : (
          <>
            {multi && (
              <div className="flex flex-wrap gap-3">
                {summaries.map(s => (
                  <div key={s.className} className="min-w-[10rem] rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
                    <p className="text-xs font-semibold text-slate-500">{s.className || '(반 없음)'} · {s.count}명</p>
                    <p className="mt-1 text-2xl font-extrabold text-indigo-900">{s.avgPercent ?? '—'}<span className="text-sm font-semibold text-slate-400">%</span></p>
                    <p className="text-[11px] text-slate-400">평균 백분율{s.pending ? ` · 빈칸 ${s.pending}` : ''}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-slate-500">성적에 넣을 배정</span>
              {allCols.map(c => {
                const on = !hidden.includes(c.id)
                return (
                  <button key={c.id} onClick={() => toggleColumn(c.id)} title={on ? '누르면 성적표에서 뺍니다' : '누르면 성적표에 넣습니다'}
                    className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${on ? 'bg-indigo-50 text-indigo-700 ring-indigo-200' : 'bg-white text-slate-400 line-through ring-slate-200'}`}>
                    {c.title}
                  </button>
                )
              })}
            </div>

            <p className="text-xs text-slate-500">
              열 제목을 누르면 정렬됩니다(점수 없는 학생은 늘 아래). 점수는 대시보드와 같은 기준(기본점수 반영)이고, 백분율은 점수가 있는 배정 만점 대비입니다.
              {multi && ' 그 반에 내지 않은 배정은 · 로 보이고 합계에 넣지 않습니다.'}
              {pendingTotal > 0 && <span className="text-amber-700"> 아직 점수가 없는 칸 {pendingTotal}개: 채점을 마치거나 미참여 점수를 주면 채워집니다.</span>}
            </p>

            <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <SortHead label="학번" sortKey="studentNo" sort={sort} setSort={setSort} className={`sticky left-0 z-10 w-16 min-w-[4rem] bg-slate-50 text-left ${thBase}`} />
                    <SortHead label="이름" sortKey="name" sort={sort} setSort={setSort} className={`sticky left-16 z-10 bg-slate-50 text-left ${thBase}`} />
                    {multi && <SortHead label="반" sortKey="className" sort={sort} setSort={setSort} className={`text-left ${thBase}`} />}
                    {book.columns.map((c, i) => (
                      <SortHead key={c.id} label={<span className="line-clamp-2 break-keep">{c.closed ? '🔒 ' : ''}{c.title}</span>} sortKey={i} sort={sort} setSort={setSort} className={`min-w-[7rem] text-center ${thBase}`}>
                        <span className="block font-normal text-slate-400">
                          {c.max}점 · <button type="button" onClick={() => navigate(`/admin/assignments/${c.id}`)} className="hover:text-indigo-700 hover:underline">대시보드</button>
                        </span>
                      </SortHead>
                    ))}
                    <SortHead label="합계" sortKey="total" sort={sort} setSort={setSort} className={`bg-indigo-50 text-center text-indigo-800 ${thBase}`} />
                    <SortHead label="%" sortKey="percent" sort={sort} setSort={setSort} className={`bg-indigo-50 text-center text-indigo-800 ${thBase}`} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(r => (
                    <tr key={r.email} className="hover:bg-slate-50/60">
                      <td className="sticky left-0 w-16 min-w-[4rem] bg-white px-3 py-2 font-mono text-xs text-slate-500">{r.studentNo}</td>
                      <td className="sticky left-16 whitespace-nowrap bg-white px-3 py-2 font-medium text-slate-800" title={r.email}>{r.name}</td>
                      {multi && <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{r.className}</td>}
                      {r.cells.map((cell, i) => <td key={book.columns[i].id} className="px-3 py-2 text-center"><Cell cell={cell} /></td>)}
                      <td className="whitespace-nowrap bg-indigo-50/40 px-3 py-2 text-center">
                        <span className="font-bold text-indigo-900">{r.total ?? '—'}</span>
                        <span className="text-xs text-slate-400"> / {r.max}</span>
                        {r.pending > 0 && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700" title="점수가 없는 배정 수">빈칸 {r.pending}</span>}
                      </td>
                      <td className="bg-indigo-50/40 px-3 py-2 text-center font-semibold text-indigo-900">{r.percent ?? '—'}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr><td colSpan={book.columns.length + (multi ? 5 : 4)} className="px-3 py-8 text-center text-sm text-slate-400">반 명단이 비었습니다. 반 관리에서 명단을 새로 고쳐 주세요.</td></tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs">
                  <tr>
                    <td className="sticky left-0 bg-slate-50 px-3 py-2" />
                    <td className="sticky left-16 bg-slate-50 px-3 py-2 font-semibold text-slate-600">평균</td>
                    {multi && <td />}
                    {book.averages.map((a, i) => <td key={book.columns[i].id} className="px-3 py-2 text-center font-semibold text-slate-700">{a ?? '—'}</td>)}
                    <td className="bg-indigo-50 px-3 py-2" />
                    <td className="bg-indigo-50 px-3 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </main>
      {neisOpen && fullBook && <NeisFillDialog book={fullBook} onClose={() => setNeisOpen(false)} />}
    </div>
  )
}

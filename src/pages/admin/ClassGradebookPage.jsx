import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import AppHeader from '../../components/brand/AppHeader.jsx'
import { getClass, loadGradebookColumns } from '../../services/classes.js'
import { listAssignments, getAssignmentClassrooms } from '../../services/essay.js'
import { assignmentsOfClass } from '../../utils/classRoster.js'
import { buildGradebook, gradebookSheet, CELL, CELL_LABEL } from '../../utils/gradebook.js'
import { sheetsToXlsxBlob, downloadBlob } from '../../utils/spreadsheetFile.js'
import NeisFillDialog from '../../components/grading/NeisFillDialog.jsx'

// 반별 성적표 — 반 명단 학생 × 그 반이 들어간 채점 배정. 배정은 여러 반을 묶어 채점해도 여기서는 이 반 학생만 나온다.
// 칸 점수는 대시보드·Classroom 점수와 같은 기준(다 채점한 답안의 기본점수 반영 총점, 없으면 미참여 점수).

const hiddenKey = classId => `essay-gradebook-hidden:${classId}`
const readHidden = classId => {
  try { return JSON.parse(localStorage.getItem(hiddenKey(classId)) || '[]') } catch { return [] }
}

function Cell({ cell }) {
  if (cell.state === CELL.done) return <span className="font-semibold text-slate-900">{cell.score}</span>
  if (cell.state === CELL.absentScored) {
    return <span className="font-semibold text-slate-900">{cell.score}<span className="ml-1 rounded bg-orange-50 px-1 text-[10px] font-medium text-orange-600">미참여</span></span>
  }
  if (cell.state === CELL.partial) {
    return <span className="text-xs text-amber-600" title="제출했지만 채점이 덜 됐어요">채점 중{cell.score != null ? ` (${cell.score})` : ''}</span>
  }
  if (cell.state === CELL.draft) return <span className="text-xs text-slate-400" title="답안을 쓰다가 제출하지 않았어요">미제출</span>
  return <span className="text-xs text-red-400">{CELL_LABEL.absent}</span>
}

export default function ClassGradebookPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [cls, setCls] = useState(null)
  const [columns, setColumns] = useState(null)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(() => readHidden(classId))
  const [exporting, setExporting] = useState(false)
  const [neisOpen, setNeisOpen] = useState(false)

  useEffect(() => {
    if (!user) return
    let alive = true
    ;(async () => {
      try {
        const c = await getClass(classId)
        if (!c) throw new Error('반을 찾을 수 없습니다.')
        const linked = assignmentsOfClass(c, await listAssignments(user.uid), getAssignmentClassrooms)
        const cols = await loadGradebookColumns(user.uid, linked)
        if (!alive) return
        setCls(c)
        setColumns(cols)
      } catch (err) {
        console.error('성적표 불러오기 실패:', err)
        if (alive) setError(`성적표를 불러오지 못했습니다: ${err.message || err.code}`)
      }
    })()
    return () => { alive = false }
  }, [classId, user])

  const shown = useMemo(() => (columns || []).filter(c => !hidden.includes(c.assignment.id)), [columns, hidden])
  const book = useMemo(() => (cls && columns ? buildGradebook({ members: cls.members, columns: shown }) : null), [cls, columns, shown])
  // 나이스 양식은 성적에서 뺀 배정도 고를 수 있게 전체로
  const fullBook = useMemo(() => (cls && columns ? buildGradebook({ members: cls.members, columns }) : null), [cls, columns])
  const allCols = fullBook?.columns || []

  function toggleColumn(id) {
    setHidden(h => {
      const next = h.includes(id) ? h.filter(x => x !== id) : [...h, id]
      try { localStorage.setItem(hiddenKey(classId), JSON.stringify(next)) } catch { /* 이번 화면에서만 */ }
      return next
    })
  }

  async function exportXlsx() {
    setExporting(true)
    try {
      const info = [['배정', '만점', '상태', '만든 날'], ...book.columns.map(c => [c.title, c.max, c.closed ? '마감' : '진행 중', c.at ? new Date(c.at).toLocaleDateString('ko-KR') : ''])]
      const sheet = gradebookSheet(book)
      const blob = await sheetsToXlsxBlob([
        { name: '성적표', rows: sheet, widths: [9, 10, 26, ...book.columns.map(() => 14), 8, 10, 12] },
        { name: '배정', rows: info, widths: [40, 8, 10, 14] }
      ])
      const d = new Date()
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      downloadBlob(blob, `${cls.name} 성적표 ${stamp}.xlsx`)
    } finally {
      setExporting(false)
    }
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-600">{error}</p>
        <button onClick={() => navigate('/admin/classes')} className="text-sm text-indigo-600 underline">반 관리로</button>
      </div>
    )
  }

  const pendingTotal = book ? book.rows.reduce((n, r) => n + r.pending, 0) : 0

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        title={cls ? `${cls.name} 성적표` : '성적표'}
        subtitle={cls ? `${cls.year}학년도 ${cls.term || ''} · ${Object.keys(cls.members || {}).length}명` : ''}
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
            <div className="mt-3 font-bold text-slate-800">이 반이 들어간 채점 배정이 아직 없습니다</div>
            <p className="mt-1 text-sm text-slate-500">배정을 이 반의 Classroom 수업에 게시하고 채점을 켜면 여기에 모입니다.</p>
          </div>
        ) : (
          <>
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
              여러 반을 묶은 배정이어도 이 반 학생만 나옵니다. 점수는 대시보드와 같은 기준(기본점수 반영)이에요.
              {pendingTotal > 0 && <span className="text-amber-700"> 아직 점수가 없는 칸 {pendingTotal}개: 채점을 마치거나 미참여 점수를 주면 채워집니다.</span>}
            </p>

            <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="sticky left-0 z-10 w-16 min-w-[4rem] bg-slate-50 px-3 py-2 text-left font-semibold">학번</th>
                    <th className="sticky left-16 z-10 bg-slate-50 px-3 py-2 text-left font-semibold">이름</th>
                    {book.columns.map(c => (
                      <th key={c.id} className="min-w-[7rem] px-3 py-2 text-center font-semibold">
                        <button onClick={() => navigate(`/admin/assignments/${c.id}`)} className="line-clamp-2 break-keep hover:text-indigo-700 hover:underline" title="대시보드 열기">
                          {c.closed ? '🔒 ' : ''}{c.title}
                        </button>
                        <span className="block font-normal text-slate-400">{c.max}점</span>
                      </th>
                    ))}
                    <th className="bg-indigo-50 px-3 py-2 text-center font-semibold text-indigo-800">합계</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {book.rows.map(r => (
                    <tr key={r.email} className="hover:bg-slate-50/60">
                      <td className="sticky left-0 w-16 min-w-[4rem] bg-white px-3 py-2 font-mono text-xs text-slate-500">{r.studentNo}</td>
                      <td className="sticky left-16 bg-white px-3 py-2 font-medium text-slate-800" title={r.email}>{r.name}</td>
                      {r.cells.map((cell, i) => <td key={book.columns[i].id} className="px-3 py-2 text-center"><Cell cell={cell} /></td>)}
                      <td className="bg-indigo-50/40 px-3 py-2 text-center">
                        <span className="font-bold text-indigo-900">{r.total ?? '—'}</span>
                        <span className="text-xs text-slate-400"> / {r.max}</span>
                        {r.pending > 0 && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700" title="점수가 없는 배정 수">빈칸 {r.pending}</span>}
                      </td>
                    </tr>
                  ))}
                  {book.rows.length === 0 && (
                    <tr><td colSpan={book.columns.length + 3} className="px-3 py-8 text-center text-sm text-slate-400">반 명단이 비었습니다. 반 관리에서 명단을 새로 고쳐 주세요.</td></tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs">
                  <tr>
                    <td className="sticky left-0 bg-slate-50 px-3 py-2" />
                    <td className="sticky left-16 bg-slate-50 px-3 py-2 font-semibold text-slate-600">평균</td>
                    {book.averages.map((a, i) => <td key={book.columns[i].id} className="px-3 py-2 text-center font-semibold text-slate-700">{a ?? '—'}</td>)}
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

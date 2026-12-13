import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import AppHeader from '../../components/brand/AppHeader.jsx'
import { listAssignments, getAssignmentClassrooms } from '../../services/essay.js'
import { listClasses, createClass, updateClass, saveClassMembers, deleteClass } from '../../services/classes.js'
import {
  hasClassroomConfig, hasEmailScope, isClassroomConnected, signInToClassroom, listMyCourses, listCourseStudents, getClassroomErrorMessage
} from '../../services/classroom.js'
import { assignmentsOfClass, membersFromStudents } from '../../utils/classRoster.js'
import { schoolYearOf, termOf } from '../../utils/schoolYear.js'
import { compareStudentIdentity, resolveStudentIdentity } from '../../utils/studentIdentity.js'

// 반 관리 — Classroom 수업에서 반(명단)을 가져와 서버에 둔다. 배정은 반을 여러 개 묶어 그대로 채점하고,
// 반은 명단(다른 PC에서도 미참여·다른 반 학생 표시)과 반별 성적표의 기준이 된다.

async function ensureClassroom() {
  if (!isClassroomConnected() || !hasEmailScope()) await signInToClassroom()
}

const toMillis = t => (typeof t === 'number' ? t : t?.toMillis?.() || 0)
const formatTime = ms => (ms ? new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

export default function ClassesPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [classes, setClasses] = useState(null)
  const [assignments, setAssignments] = useState([])
  const [year, setYear] = useState(() => schoolYearOf())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('') // 진행 중인 일(버튼 잠금)
  const [importOpen, setImportOpen] = useState(false)
  const [courses, setCourses] = useState(null)
  const [picked, setPicked] = useState([])
  const [importTerm, setImportTerm] = useState(() => termOf())
  const [openMembers, setOpenMembers] = useState(null) // 명단을 펼친 반 id
  const [showArchived, setShowArchived] = useState(false)
  const [selected, setSelected] = useState([]) // 합쳐 볼 반 id

  async function reload() {
    const [cls, as] = await Promise.all([listClasses(user.uid), listAssignments(user.uid)])
    setClasses(cls)
    setAssignments(as)
  }
  useEffect(() => {
    if (user) reload().catch(err => setError(`반 목록을 불러오지 못했습니다: ${err.message || err.code}`))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const years = useMemo(() => {
    const set = new Set([schoolYearOf(), ...(classes || []).map(c => c.year).filter(Boolean)])
    return [...set].sort((a, b) => b - a)
  }, [classes])
  const ofYear = (classes || []).filter(c => c.year === year)
  const active = ofYear.filter(c => !c.archived)
  const archived = ofYear.filter(c => c.archived)
  const linkedCourseIds = new Set((classes || []).filter(c => c.year === year).map(c => c.courseId).filter(Boolean))

  async function run(label, fn) {
    setError('')
    setBusy(label)
    try {
      await fn()
    } catch (err) {
      console.error(label, err)
      setError(err?.result?.error || err?.status ? getClassroomErrorMessage(err, label) : `${label} 실패: ${err.message || err.code || err}`)
    } finally {
      setBusy('')
    }
  }

  function openImport() {
    run('Classroom 수업 불러오기', async () => {
      await ensureClassroom()
      const list = await listMyCourses()
      setCourses(list)
      setPicked(list.filter(c => !linkedCourseIds.has(c.id)).map(c => c.id))
      setImportOpen(true)
    })
  }

  function doImport() {
    run('반 가져오기', async () => {
      await ensureClassroom()
      for (const courseId of picked) {
        const course = courses.find(c => c.id === courseId)
        const students = await listCourseStudents(courseId)
        const members = membersFromStudents(students)
        if (students.length > 0 && Object.keys(members).length === 0) {
          throw new Error('학생 이메일을 볼 권한이 없습니다. 다시 눌러 Google 권한 화면에서 "학생 이메일 주소 보기"까지 체크해 주세요.')
        }
        await createClass(user.uid, {
          name: course.name + (course.section ? ` ${course.section}` : ''),
          year,
          term: importTerm,
          courseId,
          courseName: course.name,
          members
        })
      }
      setImportOpen(false)
      await reload()
    })
  }

  function refreshMembers(cls) {
    run('명단 새로 고침', async () => {
      await ensureClassroom()
      const members = membersFromStudents(await listCourseStudents(cls.courseId))
      if (Object.keys(members).length === 0 && !window.confirm('Classroom에서 학생을 한 명도 못 찾았습니다(이메일 권한이 빠졌을 수도 있어요). 그래도 명단을 비울까요?')) return
      await saveClassMembers(cls.id, members)
      await reload()
    })
  }

  function rename(cls) {
    const name = window.prompt('반 이름', cls.name || '')
    if (name == null || !name.trim() || name.trim() === cls.name) return
    run('이름 바꾸기', async () => { await updateClass(cls.id, { name: name.trim() }); await reload() })
  }

  function toggleArchive(cls) {
    run(cls.archived ? '보관 해제' : '보관', async () => { await updateClass(cls.id, { archived: !cls.archived }); await reload() })
  }

  function remove(cls) {
    if (!window.confirm(`"${cls.name}" 반을 지울까요?\n\n반(명단)만 지워지고 배정·학생 답안·점수는 그대로 남습니다. 지운 반은 되살릴 수 없지만 Classroom에서 다시 가져올 수 있어요.`)) return
    run('반 지우기', async () => { await deleteClass(cls.id); await reload() })
  }

  function ClassCard({ cls }) {
    const memberList = Object.entries(cls.members || {})
      .map(([email, m]) => ({ email, ...resolveStudentIdentity(m.name || email) }))
      .sort(compareStudentIdentity)
    const linked = assignmentsOfClass(cls, assignments, getAssignmentClassrooms)
    return (
      <div className={`rounded-2xl bg-white p-5 shadow-sm ring-1 ${selected.includes(cls.id) ? 'ring-2 ring-indigo-400' : 'ring-slate-200'} ${cls.archived ? 'opacity-70' : ''}`}>
        <div className="flex flex-wrap items-start gap-2">
          <input type="checkbox" className="mt-1 h-4 w-4" aria-label={`${cls.name} 합쳐 보기에 넣기`} title="여러 반 합쳐 보기에 넣기"
            checked={selected.includes(cls.id)} onChange={e => setSelected(s => (e.target.checked ? [...s, cls.id] : s.filter(x => x !== cls.id)))} />
          <div className="min-w-0 flex-1">
            <h3 className="break-keep font-bold text-slate-900">{cls.name}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {cls.year}학년도 {cls.term || ''}
              {cls.courseName && <span className="text-emerald-700"> · 🎓 {cls.courseName}</span>}
            </p>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">{memberList.length}명</span>
        </div>

        <p className="mt-2 text-[11px] text-slate-400">명단 {formatTime(toMillis(cls.rosterLoadedAt)) || '없음'} 가져옴</p>

        <div className="mt-3 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-600">이 반이 들어간 배정 {linked.length}개</p>
          {linked.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {linked.slice(0, 6).map(a => (
                <li key={a.id}>
                  <button onClick={() => navigate(`/admin/assignments/${a.id}`)} className="max-w-full truncate text-left text-xs text-indigo-600 hover:underline">
                    {a.status === 'closed' ? '🔒 ' : '● '}{a.title || '(제목 없음)'}
                  </button>
                </li>
              ))}
              {linked.length > 6 && <li className="text-xs text-slate-400">외 {linked.length - 6}개</li>}
            </ul>
          )}
        </div>

        {openMembers === cls.id && (
          <ol className="mt-3 max-h-64 overflow-y-auto rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
            {memberList.map(m => (
              <li key={m.email} className="flex gap-2 py-0.5">
                <span className="w-14 shrink-0 font-mono text-slate-500">{m.studentNo || ''}</span>
                <span className="w-16 shrink-0 font-medium">{m.name}</span>
                <span className="min-w-0 truncate text-slate-400">{m.email}</span>
              </li>
            ))}
            {memberList.length === 0 && <li className="text-slate-400">명단이 비었습니다.</li>}
          </ol>
        )}

        <button onClick={() => navigate(`/admin/classes/${cls.id}/grades`)}
          className="mt-3 w-full rounded-xl bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          📊 성적표
        </button>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <button onClick={() => setOpenMembers(openMembers === cls.id ? null : cls.id)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
            {openMembers === cls.id ? '명단 접기' : '명단 보기'}
          </button>
          {cls.courseId && hasClassroomConfig() && (
            <button disabled={!!busy} onClick={() => refreshMembers(cls)} className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-40">
              명단 새로 고침
            </button>
          )}
          <button disabled={!!busy} onClick={() => rename(cls)} className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40">이름 바꾸기</button>
          <button disabled={!!busy} onClick={() => toggleArchive(cls)} className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40">
            {cls.archived ? '보관 해제' : '보관'}
          </button>
          <button disabled={!!busy} onClick={() => remove(cls)} className="ml-auto rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40">지우기</button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader title="반 관리" subtitle="Classroom 수업에서 반 명단을 가져와 둡니다" onBack={() => navigate('/admin')}>
        {hasClassroomConfig() && (
          <button disabled={!!busy} onClick={openImport} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-40">
            + Classroom에서 반 가져오기
          </button>
        )}
      </AppHeader>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        <div className="rounded-2xl bg-indigo-50 px-4 py-3 text-sm leading-relaxed text-indigo-900">
          배정은 지금처럼 <b>여러 반을 묶어서</b> 한 번에 채점합니다. 반은 <b>명단</b>을 서버에 두는 곳이에요. 반을 가져와 두면
          어느 PC에서 대시보드를 열어도 미참여·다른 반 학생이 바로 보이고, 배정 대시보드에서 &lsquo;명단 다시 불러오기&rsquo;를 누르면 반 명단도 함께 새로워집니다.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {years.map(y => (
            <button key={y} onClick={() => setYear(y)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${y === year ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
              {y}학년도
            </button>
          ))}
          {busy && <span className="ml-2 text-sm text-slate-500">{busy} 중…</span>}
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length ? `${selected.length}개 반 고름` : '반 카드의 체크로 여러 반을 골라 합쳐 볼 수 있어요'}</span>
            {selected.length > 0 && <button onClick={() => setSelected([])} className="text-xs text-slate-400 underline">선택 해제</button>}
            <button disabled={selected.length < 2} onClick={() => navigate(`/admin/gradebook?classes=${selected.join(',')}`)}
              className="rounded-xl bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">
              📊 합쳐 보기
            </button>
          </div>
        </div>

        {error && <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        {importOpen && (
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold text-slate-900">가져올 Classroom 수업 고르기</h2>
            <p className="mt-1 text-xs text-slate-500">{year}학년도 반으로 만들고 학생 명단(이름·이메일)을 함께 가져옵니다. 이미 가져온 수업은 흐리게 보여요.</p>
            <div className="mt-3 flex items-center gap-2 text-sm">
              <span className="text-slate-600">학기</span>
              {['1학기', '2학기'].map(t => (
                <label key={t} className="flex items-center gap-1">
                  <input type="radio" checked={importTerm === t} onChange={() => setImportTerm(t)} /> {t}
                </label>
              ))}
            </div>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {(courses || []).map(c => {
                const done = linkedCourseIds.has(c.id)
                return (
                  <li key={c.id}>
                    <label className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-slate-200 ${done ? 'text-slate-400' : 'hover:bg-slate-50'}`}>
                      <input type="checkbox" checked={picked.includes(c.id)}
                        onChange={e => setPicked(p => (e.target.checked ? [...p, c.id] : p.filter(x => x !== c.id)))} />
                      <span className="min-w-0 truncate">{c.name}{c.section ? ` · ${c.section}` : ''}</span>
                      {done && <span className="ml-auto shrink-0 text-xs">가져옴</span>}
                    </label>
                  </li>
                )
              })}
              {courses?.length === 0 && <li className="text-sm text-slate-400">진행 중인 수업이 없습니다.</li>}
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setImportOpen(false)} className="rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">취소</button>
              <button disabled={!picked.length || !!busy} onClick={doImport} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-40">
                {picked.length}개 수업 가져오기
              </button>
            </div>
          </div>
        )}

        {classes == null ? (
          <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-brand" /></div>
        ) : active.length === 0 && archived.length === 0 ? (
          <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-slate-300 py-16 text-center">
            <div className="text-4xl">🏫</div>
            <div className="mt-3 font-bold text-slate-800">{year}학년도 반이 아직 없습니다</div>
            <p className="mt-1 text-sm text-slate-500">위의 &lsquo;Classroom에서 반 가져오기&rsquo;로 수업과 명단을 가져오세요.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {active.map(c => <React.Fragment key={c.id}>{ClassCard({ cls: c })}</React.Fragment>)}
            </div>
            {archived.length > 0 && (
              <div>
                <button onClick={() => setShowArchived(v => !v)} className="text-sm font-medium text-slate-500 hover:text-slate-800">
                  {showArchived ? '▾' : '▸'} 보관한 반 {archived.length}개
                </button>
                {showArchived && (
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {archived.map(c => <React.Fragment key={c.id}>{ClassCard({ cls: c })}</React.Fragment>)}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}

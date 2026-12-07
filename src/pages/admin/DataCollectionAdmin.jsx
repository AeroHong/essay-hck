import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { getAssignment, getAssignmentClassrooms } from '../../services/essay.js'
import { subscribeDataSets, createDataSet, updateDataSet, deleteDataSet, subscribeRows, setMemberTeam, removeMember, putMember, listCourseGroupings } from '../../services/dataSets.js'
import { signInToClassroom, listCourseStudents, isClassroomConnected, hasEmailScope, getClassroomErrorMessage } from '../../services/classroom.js'
import { memberKey, mergeRosterMembers, groupMembersByTeam, applyTeamsFrom, groupedCount } from '../../utils/dataCollection.js'
import { emailHash } from '../../utils/emailHash.js'
import AppHeader from '../../components/brand/AppHeader.jsx'
import GroupingImport from '../../components/data/GroupingImport.jsx'
import DataTablePanel from '../../components/data/DataTablePanel.jsx'

/**
 * Classroom 수업의 학생 명단 → [{emailHash, displayName}] (이메일은 브라우저에서 해시로 바꾼 뒤 버린다).
 * 학생 이메일 권한이 빠져 있으면 이메일이 비어 오므로 오류로 알린다.
 */
async function fetchRosterHashed(courseId) {
  if (!isClassroomConnected() || !hasEmailScope()) await signInToClassroom()
  const students = await listCourseStudents(courseId)
  if (students.length > 0 && students.every(s => !s.email)) {
    throw new Error('학생 이메일을 볼 권한이 없어 명단을 맞출 수 없어요. 다시 시도해서 Google 권한 화면의 "학생 이메일 주소 보기"까지 체크해 주세요.')
  }
  return Promise.all(students.filter(s => s.email).map(async s => ({ emailHash: await emailHash(s.email), displayName: s.name })))
}

function errorText(err, what) {
  return err?.message?.includes('권한') ? err.message : getClassroomErrorMessage(err, what)
}

/**
 * 교사: 공동 데이터 수집 관리 — 반(데이터 세트)마다 모둠 편성과 학급 데이터를 본다.
 * 배정 문서의 dataCollection.design이 어떤 행이 있는지 정하고, 반마다 essayDataSets 문서 하나가 있다.
 * Classroom에 게시한 배정이면 수업마다 반을 만들고 명단을 Classroom에서 불러온다.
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
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState(null) // {tone:'ok'|'err', text}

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
  const classrooms = useMemo(() => getAssignmentClassrooms(assignment), [assignment])
  const unlinkedCourses = classrooms.filter(c => !sets?.some(s => s.courseId === c.courseId))

  async function handleAddSet() {
    const label = window.prompt('반 이름을 입력하세요 (예: 1반, 3-2)', sets?.length ? '' : '1반')
    if (!label?.trim()) return
    const id = await createDataSet(assignment, label)
    setSelectedId(id)
    setTab('members')
  }

  /** Classroom에 게시한 수업마다 반을 만들고 명단까지 불러온다(이미 반이 있는 수업은 건너뜀). */
  async function handleCreateFromClassroom() {
    setBusy('classroom')
    setNotice(null)
    try {
      let firstId = ''
      let total = 0
      let reused = 0
      // 같은 수업으로 만든 다른 배정의 모둠 편성 — 있으면 그대로 쓸지 묻는다
      const previous = await listCourseGroupings(assignment.createdBy, unlinkedCourses.map(c => c.courseId), assignment.id).catch(err => {
        console.warn('이전 모둠 편성 조회 실패:', err)
        return []
      })
      for (const c of unlinkedCourses) {
        const roster = await fetchRosterHashed(c.courseId)
        let { members } = mergeRosterMembers({}, roster)
        const prev = previous.find(p => p.courseId === c.courseId)
        if (prev && window.confirm(`'${c.courseName || c.courseId}' 수업은 다른 배정 '${prev.assignmentTitle}'에서 모둠을 나눈 적이 있어요 (${groupedCount(prev.members)}명).
그 모둠 편성을 그대로 가져올까요?`)) {
          members = applyTeamsFrom(members, prev.members).members
          reused += 1
        }
        const id = await createDataSet(assignment, c.courseName || c.courseId, { courseId: c.courseId, courseName: c.courseName || '', members })
        if (!firstId) firstId = id
        total += roster.length
      }
      if (firstId) setSelectedId(firstId)
      setTab('members')
      setNotice({ tone: 'ok', text: `Classroom 수업 ${unlinkedCourses.length}개로 반을 만들고 학생 ${total}명을 불러왔어요. ${reused ? `${reused}개 반은 이전 배정의 모둠 편성을 가져왔어요 — 확인해 보세요.` : '이제 모둠을 나누세요.'}` })
    } catch (err) {
      console.error('Classroom 반 만들기 실패:', err)
      setNotice({ tone: 'err', text: errorText(err, '명단 조회') })
    } finally {
      setBusy('')
    }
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
                {s.courseId && <span className="mr-1" aria-label="Classroom 연결">🎓</span>}
                {s.label}{s.status === 'locked' && ' 🔒'}
              </button>
            ))}
            {unlinkedCourses.length > 0 && (
              <button
                onClick={handleCreateFromClassroom}
                disabled={Boolean(busy)}
                className="rounded-full bg-indigo-600 px-3.5 py-1.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                title={unlinkedCourses.map(c => c.courseName || c.courseId).join(', ')}
              >
                {busy === 'classroom' ? '불러오는 중…' : `🎓 Classroom 수업으로 반 만들기 (${unlinkedCourses.length})`}
              </button>
            )}
            <button onClick={handleAddSet} className="rounded-full border border-dashed border-indigo-300 px-3.5 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50">
              + 반 직접 추가
            </button>
          </div>
          {notice && (
            <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${notice.tone === 'err' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{notice.text}</p>
          )}
          {sets.length === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {classrooms.length > 0
                ? 'Classroom에 게시한 배정이에요. "Classroom 수업으로 반 만들기"를 누르면 수업마다 반이 생기고 학생 명단이 들어옵니다. 학생은 로그인 계정으로 자기 모둠을 찾아요.'
                : '먼저 반을 추가하세요. 반마다 데이터표가 따로 만들어지고, 학생은 모둠 명단(학번)으로 자기 반을 찾아 들어갑니다. 한 반만 가르치면 반 하나만 만들면 됩니다.'}
            </p>
          )}
        </div>

        {selected && (
          <>
            <div className="flex items-center gap-1 border-b border-gray-200">
              {[['data', '데이터'], ['members', `모둠 편성 (${Object.values(selected.members || {}).filter(m => !m.missing).length}명)`]].map(([k, label]) => (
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
              ? <MembersPanel set={selected} design={design} classrooms={classrooms} sets={sets} />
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

/** 모둠 편성 — Classroom 명단 불러오기/다시 불러오기, 모둠 나누기, 학생마다 모둠 바꾸기(끌어서 옮기기)·추가·삭제 */
function MembersPanel({ set, design, classrooms, sets }) {
  const teamCount = Number(design.teamCount) || 1
  const [importing, setImporting] = useState(false)
  const [newNo, setNewNo] = useState('')
  const [newName, setNewName] = useState('')
  const [newTeam, setNewTeam] = useState(1)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [dragKey, setDragKey] = useState('')
  const [overTeam, setOverTeam] = useState(null)
  const [linkCourse, setLinkCourse] = useState('')
  const members = set.members || {}
  const linkableCourses = classrooms.filter(c => !sets.some(s => s.courseId === c.courseId))

  // 같은 Classroom 수업으로 만든 다른 배정의 모둠 편성(Classroom 연결 반에서만)
  const [sources, setSources] = useState([])
  const [sourceId, setSourceId] = useState('')
  useEffect(() => {
    setSources([]); setSourceId('')
    if (!set.courseId) return
    let alive = true
    listCourseGroupings(set.teacherUid, [set.courseId], set.assignmentId)
      .then(list => { if (alive) { setSources(list); setSourceId(list[0]?.id || '') } })
      .catch(err => console.warn('다른 배정 모둠 편성 조회 실패:', err))
    return () => { alive = false }
  }, [set.id, set.courseId, set.teacherUid, set.assignmentId])

  async function reuseGrouping() {
    const src = sources.find(x => x.id === sourceId)
    if (!src) return
    const { members: next, matched, unmatched, maxTeam } = applyTeamsFrom(members, src.members)
    const over = maxTeam > teamCount ? `
※ 가져오는 편성은 ${maxTeam}모둠까지 있는데 이 배정은 ${teamCount}모둠이에요. 설계에서 모둠 수를 늘려야 모두 보여요.` : ''
    if (groupedCount(members) && !window.confirm(`지금 모둠 편성을 '${src.assignmentTitle}'의 편성으로 바꿀까요?
같은 학생 ${matched}명은 그 모둠으로, 나머지 ${unmatched}명은 '모둠 없음'으로 가요.${over}`)) return
    try {
      await save(next)
      setNotice({ tone: 'ok', text: `'${src.assignmentTitle}'의 모둠 편성을 가져왔어요 — ${matched}명 배정${unmatched ? `, ${unmatched}명은 '모둠 없음'(새로 온 학생 등)` : ''}.${over ? ` ${maxTeam}모둠까지 있어 설계의 모둠 수를 확인하세요.` : ''}` })
    } catch (err) {
      fail(err)
    }
  }

  const byTeam = useMemo(() => groupMembersByTeam(members, teamCount), [members, teamCount])

  // 명단 전체 저장은 '모둠 나누기'(한꺼번에 바꿈)에서만. 한 명씩 고칠 때는 그 학생 칸만 저장해서
  // 빠르게 여러 명을 옮겨도 앞의 변경이 묻히지 않게 한다.
  const save = next => updateDataSet(set.id, { members: next })
  const fail = err => {
    console.error('모둠 편성 저장 실패:', err)
    setNotice({ tone: 'err', text: '저장하지 못했어요. 다시 시도해 주세요.' })
  }
  const moveTo = (key, team) => setMemberTeam(set.id, key, team || null).catch(fail)
  /** 명단에서 지우기 — 모둠 칸의 ✕는 '모둠 없음'으로 보내고, 여기는 '모둠 없음'·'명단에 없음'에서만 */
  function removeFromRoster(m) {
    const msg = m.emailHash && !m.missing
      ? `${m.no} ${m.name} 학생을 명단에서 지울까요? Classroom 명단을 다시 불러오면 '모둠 없음'으로 돌아와요.`
      : `${m.no} ${m.name} 학생을 명단에서 지울까요?`
    if (!window.confirm(msg)) return
    removeMember(set.id, m.key).catch(fail)
  }
  async function add() {
    if (!newNo.trim() && !newName.trim()) return
    const m = { no: newNo.trim(), name: newName.trim(), team: Number(newTeam) || null }
    try {
      await putMember(set.id, memberKey(m), m)
      setNewNo('')
      setNewName('')
    } catch (err) {
      fail(err)
    }
  }

  /** Classroom 명단 불러오기(연결된 반) 또는 이 반을 수업과 연결하며 불러오기 */
  async function loadRoster(courseId) {
    setBusy(true)
    setNotice(null)
    try {
      const roster = await fetchRosterHashed(courseId)
      const { members: next, added, missing } = mergeRosterMembers(members, roster)
      const course = classrooms.find(c => c.courseId === courseId)
      await updateDataSet(set.id, {
        members: next,
        ...(!set.courseId && { courseId, courseName: course?.courseName || '' })
      })
      setNotice({ tone: 'ok', text: `Classroom 명단 ${roster.length}명을 불러왔어요 — 새로 들어온 학생 ${added}명${missing ? `, 명단에서 빠진 학생 ${missing}명(아래 '명단에 없음'에서 확인)` : ''}. 기존 모둠은 그대로예요.` })
    } catch (err) {
      console.error('명단 불러오기 실패:', err)
      setNotice({ tone: 'err', text: errorText(err, '명단 조회') })
    } finally {
      setBusy(false)
    }
  }

  function onDrop(team) {
    if (dragKey) moveTo(dragKey, team)
    setDragKey('')
    setOverTeam(null)
  }

  const memberChip = m => (
    <li
      key={m.key}
      draggable={!m.missing}
      onDragStart={e => { setDragKey(m.key); e.dataTransfer.effectAllowed = 'move' }}
      onDragEnd={() => { setDragKey(''); setOverTeam(null) }}
      className={`flex items-center gap-1.5 rounded-md px-1 text-xs ${m.missing ? '' : 'cursor-grab hover:bg-gray-50'} ${dragKey === m.key ? 'opacity-40' : ''}`}
    >
      {!m.missing && <span className="text-gray-300" aria-hidden="true">⠿</span>}
      <span className="flex-1 truncate text-gray-800" title={m.emailHash ? 'Classroom 명단 학생 — 로그인 계정으로 찾아요' : '직접 넣은 학생 — 학번(없으면 이름)으로 찾아요'}>
        {m.no} {m.name}{m.emailHash && <span className="ml-1 text-[10px] text-indigo-400">🎓</span>}
      </span>
      {m.missing ? (
        <span className="text-[10px] text-amber-700">Classroom에서 빠짐</span>
      ) : (
        <select value={m.team || ''} onChange={e => moveTo(m.key, Number(e.target.value))} className="rounded border border-gray-200 px-1 py-0.5 text-[11px]" title="모둠 바꾸기">
          <option value="">-</option>
          {Array.from({ length: teamCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}모둠</option>)}
        </select>
      )}
      {m.team && !m.missing ? (
        <button onClick={() => moveTo(m.key, null)} className="text-gray-300 hover:text-amber-600" title="모둠에서 빼기('모둠 없음'으로)" aria-label={`${m.name} 모둠에서 빼기`}>✕</button>
      ) : (
        <button onClick={() => removeFromRoster(m)} className="text-gray-300 hover:text-red-500" title="명단에서 지우기" aria-label={`${m.name} 명단에서 지우기`}>🗑</button>
      )}
    </li>
  )

  const dropZone = team => ({
    onDragOver: e => { if (dragKey) { e.preventDefault(); setOverTeam(team) } },
    onDragLeave: () => setOverTeam(prev => (prev === team ? null : prev)),
    onDrop: e => { e.preventDefault(); onDrop(team) }
  })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white p-4">
        {set.courseId ? (
          <button onClick={() => loadRoster(set.courseId)} disabled={busy} className="rounded-xl border border-indigo-300 bg-white px-4 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">
            {busy ? '불러오는 중…' : '🎓 Classroom 명단 다시 불러오기'}
          </button>
        ) : linkableCourses.length > 0 && (
          <span className="flex items-center gap-1.5">
            <select value={linkCourse} onChange={e => setLinkCourse(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-2 text-sm">
              <option value="">Classroom 수업 고르기</option>
              {linkableCourses.map(c => <option key={c.courseId} value={c.courseId}>{c.courseName || c.courseId}</option>)}
            </select>
            <button onClick={() => linkCourse && loadRoster(linkCourse)} disabled={!linkCourse || busy} className="rounded-xl border border-indigo-300 bg-white px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40">
              {busy ? '불러오는 중…' : '이 반과 연결하고 명단 불러오기'}
            </button>
          </span>
        )}
        <button onClick={() => setImporting(true)} disabled={!Object.keys(members).length && Boolean(set.courseId)} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
          {Object.values(members).some(m => m.emailHash) ? '🔀 모둠 나누기 (성적 파일 · 학번 순)' : '📥 모둠 편성 가져오기 (명단·성적 파일)'}
        </button>
        {sources.length > 0 && (
          <span className="flex items-center gap-1.5">
            <select value={sourceId} onChange={e => setSourceId(e.target.value)} className="max-w-[16rem] rounded-lg border border-gray-200 px-2 py-2 text-sm" title="같은 Classroom 수업으로 만든 다른 배정의 모둠 편성">
              {sources.map(x => <option key={x.id} value={x.id}>{x.assignmentTitle} · {groupedCount(x.members)}명</option>)}
            </select>
            <button onClick={reuseGrouping} className="rounded-xl border border-indigo-300 bg-white px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50">
              📋 이 모둠 편성 가져오기
            </button>
          </span>
        )}
        <span className="ml-auto flex gap-1.5">
          {[['overview', '🖨 전체 모둠표'], ['cards', '🖨 모둠별 명단']].map(([kind, label]) => (
            <a
              key={kind}
              href={`/admin/assignments/${set.assignmentId}/data/print?set=${set.id}&kind=${kind}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              title="새 탭에서 인쇄 미리보기를 열어요"
            >
              {label}
            </a>
          ))}
        </span>
        <p className="w-full text-xs text-gray-500">
          {set.courseId
            ? <>Classroom 명단 학생은 <b>로그인 계정</b>으로 자기 모둠을 찾아요. 학생을 끌어서 다른 모둠에 놓거나, 옆의 칸에서 모둠을 고르세요. ✕는 모둠에서 빼기(모둠 없음으로), 🗑는 명단에서 지우기예요. 새로 들어온 학생은 '다시 불러오기'를 누르면 '모둠 없음'에 들어와요.</>
            : <>학생은 이 명단의 <b>학번</b>(없으면 이름)으로 자기 모둠을 찾습니다. 명단이 비어 있으면 학생이 모둠 번호를 직접 고릅니다.</>}
        </p>
        {notice && <p className={`w-full rounded-lg px-3 py-2 text-xs ${notice.tone === 'err' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{notice.text}</p>}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {byTeam.teams.map((list, i) => (
          <div key={i} {...dropZone(i + 1)} className={`rounded-2xl border bg-white p-3 transition-colors ${overTeam === i + 1 ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200'}`}>
            <p className="mb-2 text-sm font-bold text-indigo-700">{i + 1}모둠 <span className="font-normal text-gray-400">· {list.length}명</span></p>
            <ul className="min-h-[2rem] space-y-1">{list.map(memberChip)}</ul>
          </div>
        ))}
      </div>
      {(byTeam.none.length > 0 || dragKey) && (
        <div {...dropZone(null)} className={`rounded-2xl border p-3 ${overTeam === null && dragKey ? 'border-amber-400' : 'border-amber-200'} bg-amber-50`}>
          <p className="mb-2 text-sm font-bold text-amber-800">모둠 없음 · {byTeam.none.length}명</p>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-3">{byTeam.none.map(memberChip)}</ul>
        </div>
      )}
      {byTeam.missing.length > 0 && (
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3">
          <p className="mb-1 text-sm font-bold text-gray-700">명단에 없음 · {byTeam.missing.length}명</p>
          <p className="mb-2 text-xs text-gray-500">Classroom 수업에서 빠진 학생이에요(전학 등). 이 학생이 입력한 측정값은 모둠 칸에 그대로 남아요. 확인했으면 🗑로 명단에서 지우세요.</p>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-3">{byTeam.missing.map(memberChip)}</ul>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-xs">
        <span className="pb-1.5 font-semibold text-gray-600">학생 한 명 직접 추가</span>
        <input value={newNo} onChange={e => setNewNo(e.target.value)} placeholder="학번" className="w-24 rounded border border-gray-200 px-2 py-1.5" />
        <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="이름" className="w-28 rounded border border-gray-200 px-2 py-1.5" />
        <select value={newTeam} onChange={e => setNewTeam(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1.5">
          {Array.from({ length: teamCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}모둠</option>)}
        </select>
        <button onClick={add} className="rounded-lg border border-indigo-300 px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-50">추가</button>
        <span className="pb-1.5 text-gray-400">(Classroom에 없는 학생용 — 학번으로 찾아요)</span>
      </div>

      {importing && (
        <GroupingImport
          teamCount={teamCount}
          members={members}
          onSave={save}
          onClose={() => setImporting(false)}
        />
      )}
    </div>
  )
}

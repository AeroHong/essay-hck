import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { getAssignment, getAssignmentClassrooms, saveSectionGrade, subscribeSubmissions } from '../../services/essay.js'
import { getTemplate } from '../../services/reportTemplates.js'
import { findSiblingRubrics, getTemplateRubrics, resetRubric, saveRubric, saveTemplateRubric, subscribeRubrics } from '../../services/rubrics.js'
import { subscribeExperimentResults } from '../../services/experiments.js'
import { useTeamExperimentResults } from '../../hooks/useTeamExperimentResults.js'
import { useDataPlacements } from '../../hooks/useDataPlacements.js'
import TeamDataView from '../../components/grading/TeamDataView.jsx'
import AppHeader from '../../components/brand/AppHeader.jsx'
import AnnotatedAnswer from '../../components/feedback/AnnotatedAnswer.jsx'
import RedMark from '../../components/grading/RedMark.jsx'
import RubricEditor from '../../components/grading/RubricEditor.jsx'
import AiGradingDialog from '../../components/grading/AiGradingDialog.jsx'
import { sanitizePassageHtml } from '../../utils/sanitizeHtml.js'
import { renderMathInElement } from '../../utils/mathExpression.js'
import { groupMap } from '../../utils/questionTree.js'
import { extraDeduction, gradableSections, gradeReason, hasRubricItems, isBlankAnswer, isCheckMode, isFilledRubric, isGradingEnabled, maxTotal, nextGrade, normalizeRubric, RUBRIC_MODES, totalOfScores, validChecks } from '../../utils/grading.js'
import { isAiGradable, loadSuggestions, storeSuggestions } from '../../utils/aiGrading.js'
import { findUndoIndex, loadGradeHistory, storeGradeHistory } from '../../utils/gradeHistory.js'
import { readRosterCache } from '../../utils/rosterCache.js'
import { loadAssignmentClassRoster } from '../../services/classes.js'
import { resolveStudentIdentity, compareStudentIdentity } from '../../utils/studentIdentity.js'

const cardClass = 'rounded-2xl border border-gray-200 bg-white p-4'
const secondaryBtn = 'rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-40'
const gradeKey = (subId, secId) => `${subId}|${secId}`
const MODE_KEY = 'essay-grade-by' // 'student'면 학생별 모드 — 이 브라우저에 기억

function Key({ children }) {
  return <kbd className="inline-block min-w-[1.5rem] rounded border border-gray-300 bg-gray-50 px-1.5 text-center font-sans text-xs font-semibold text-gray-600">{children}</kbd>
}

/** 문항 본문 — 학생을 넘겨도 그대로 있도록 답안과 따로 그린다 */
function QuestionText({ html }) {
  const ref = useRef(null)
  const clean = useMemo(() => sanitizePassageHtml(html || ''), [html])
  useLayoutEffect(() => { renderMathInElement(ref.current) }, [clean])
  return clean ? <div ref={ref} className="passage-rich text-sm leading-relaxed text-gray-800" dangerouslySetInnerHTML={{ __html: clean }} /> : null
}

/** 점수 직접 입력 칸 — Enter를 누르면 저장하고 다음 학생으로, 칸을 벗어나도 저장한다 */
function ScoreInput({ score, max, onCommit, onEnter }) {
  const [value, setValue] = useState(score == null ? '' : String(score))
  const commit = () => {
    const n = value.trim() === '' ? null : Number(value)
    const next = n === null ? null : Math.max(0, max > 0 ? Math.min(max, n) : n)
    if (next !== score) onCommit(next)
    else setValue(score == null ? '' : String(score))
  }
  return (
    <label className="flex items-center gap-2 text-sm text-gray-600">
      점수
      <input
        type="number" min="0" max={max || undefined} step="0.5" value={value}
        onChange={e => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); onEnter() } }}
        className="w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-right text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
      />
      {max > 0 && <span className="text-gray-400">/ {max}</span>}
    </label>
  )
}

/**
 * 문항별 이어 채점 — 한 문항을 고르고 학생을 차례로 넘기며 채점한다. 누르는 즉시 저장한다.
 * 학생별 모드: 한 학생의 답안 전체를 이어서 보며 문항을 차례로 채점한다(가설·해석·원인 분석을 이어 볼 때). ↑↓로 문항을 옮긴다.
 * 단축키: 0 만점, 1~9 기준, X 0점(같은 키를 다시 누르면 지움), −/+ 0.5점씩(직접 입력·감점), Enter 다음, ← 이전, → 건너뛰기,
 * A AI 제안대로, Z 보고 있는 학생의 채점 되돌리기.
 */
export default function GradingPage() {
  const { assignmentId } = useParams()
  // 학생 답안 화면의 '이 학생 채점하기' — ?student=제출물id면 학생별 모드로 그 학생부터
  const [searchParams] = useSearchParams()
  const startStudent = searchParams.get('student') || ''
  const navigate = useNavigate()
  const { user } = useAuth()
  const [assignment, setAssignment] = useState(null)
  const [template, setTemplate] = useState(null)
  const [submissions, setSubmissions] = useState(null)
  const [experimentResults, setExperimentResults] = useState({})
  const [baseRubrics, setBaseRubrics] = useState({}) // 문항 세트에 적어 둔 기본 기준
  const [ownRubrics, setOwnRubrics] = useState({}) // 이 배정에서만 고친 기준 — 있으면 기본 기준 대신 쓴다
  const [round, setRound] = useState(1) // 지금 채점 회차(채점 회차 화면에서 새 회차를 시작하면 늘어남)
  const rubrics = useMemo(() => ({ ...baseRubrics, ...ownRubrics }), [baseRubrics, ownRubrics])
  const [rubricError, setRubricError] = useState(false)
  const [siblingRubrics, setSiblingRubrics] = useState({}) // 같은 문항 세트를 쓴 다른 배정의 기준 — 이 배정에 없을 때 가져올 수 있다
  const [error, setError] = useState('')
  const [secId, setSecId] = useState('')
  const [subId, setSubId] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [includeDrafts, setIncludeDrafts] = useState(false)
  const [showNames, setShowNames] = useState(false)
  const [byStudent, setByStudent] = useState(() => { if (startStudent) return true; try { return localStorage.getItem(MODE_KEY) === 'student' } catch { return false } })
  const startedRef = useRef(false)
  const [editing, setEditing] = useState(false)
  const [savingRubric, setSavingRubric] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [savingCount, setSavingCount] = useState(0)
  const [drawnKey, setDrawnKey] = useState('') // 방금 채점한 칸만 그려지는 움직임을 준다
  const [aiOpen, setAiOpen] = useState(false)
  const [suggestions, setSuggestions] = useState(() => loadSuggestions(assignmentId)) // 문항 → 제출물 → AI 제안
  // 서버 구독보다 먼저 보이는 채점 — 빠르게 이어 눌러도 직전 값 위에 쌓이도록 ref로 들고 있는다
  const localRef = useRef(new Map())
  const undoRef = useRef(null)
  if (!undoRef.current) undoRef.current = loadGradeHistory(assignmentId)
  const listRef = useRef(null)
  const activeBlockRef = useRef(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const unsubs = []
    getAssignment(assignmentId).then(async a => {
      if (cancelled) return
      if (!a || a.createdBy !== user.uid) { setError('이 배정을 채점할 권한이 없습니다.'); return }
      if (!isGradingEnabled(a)) { setError('채점을 켜지 않은 배정입니다.'); return }
      const t = a.templateId ? await getTemplate(a.templateId) : null
      if (cancelled) return
      if (!t) { setError('문항을 불러오지 못했습니다.'); return }
      const base = await getTemplateRubrics(a.templateId).catch(err => {
        console.error('문항 세트의 채점 기준 조회 실패:', err)
        setRubricError(true)
        return {}
      })
      if (cancelled) return
      setBaseRubrics(base)
      setAssignment(a)
      setTemplate(t)
      setSecId(gradableSections(t)[0]?.id || '')
      unsubs.push(subscribeSubmissions(assignmentId, setSubmissions, user.uid))
      findSiblingRubrics(a).then(found => { if (!cancelled) setSiblingRubrics(found) }).catch(err => console.error('다른 배정의 채점 기준 조회 실패:', err))
      unsubs.push(subscribeRubrics(assignmentId, (sections, n) => { setOwnRubrics(sections); setRound(n) }, () => setRubricError(true)))
      if (a.experiment) unsubs.push(subscribeExperimentResults(assignmentId, setExperimentResults, user.uid))
    }).catch(err => {
      console.error('채점 화면 조회 실패:', err)
      if (!cancelled) setError('배정을 불러오지 못했습니다.')
    })
    return () => { cancelled = true; unsubs.forEach(u => u()) }
  }, [assignmentId, user])

  // 명단 — 이 기기에 저장된 것부터, 반 관리에 반이 있으면 그 명단으로(다른 PC에서도)
  const [roster, setRoster] = useState(() => readRosterCache(assignmentId)?.roster || null)
  useEffect(() => {
    const courseIds = getAssignmentClassrooms(assignment).map(c => c.courseId)
    if (!assignment || !user || !courseIds.length) return
    let alive = true
    loadAssignmentClassRoster(user.uid, assignment, courseIds)
      .then(found => { if (alive && found) setRoster(found.roster) })
      .catch(err => console.warn('반 명단을 못 불러옴:', err))
    return () => { alive = false }
  }, [assignment?.id, user]) // eslint-disable-line react-hooks/exhaustive-deps

  const teamStudents = useMemo(() => (submissions || []).map(s => ({ uid: s.studentUid, email: s.studentEmail, name: s.studentName })), [submissions])
  const dataDesign = assignment?.dataCollection?.design || null
  const { placements } = useDataPlacements(assignmentId, Boolean(dataDesign), teamStudents)
  const teamResults = useTeamExperimentResults(assignmentId, Boolean(assignment?.experiment && assignment?.dataCollection?.design), teamStudents)
  const experimentOf = useCallback(uid => experimentResults[uid] || teamResults[uid] || null, [experimentResults, teamResults])

  // 학번 순 전체 목록. 번호(S01…)는 필터를 바꿔도 그대로다.
  const entries = useMemo(() => {
    const courseNames = Object.fromEntries(getAssignmentClassrooms(assignment).map(c => [c.courseId, c.courseName || '']))
    return (submissions || []).map(sub => {
      const member = roster?.[(sub.rosterEmail || sub.studentEmail || '').toLowerCase()]
      return {
        sub,
        ...resolveStudentIdentity(sub.studentName, member?.name),
        className: sub.studentClass ? `${sub.studentClass}반` : (member ? courseNames[member.courseId] || '' : '')
      }
    }).sort(compareStudentIdentity).map((e, i) => ({ ...e, code: `S${String(i + 1).padStart(2, '0')}` }))
  }, [submissions, assignment, roster])
  const classNames = useMemo(() => [...new Set(entries.map(e => e.className).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko')), [entries])
  const allNames = useMemo(() => entries.map(e => e.name).filter(Boolean), [entries])
  const draftCount = entries.filter(e => e.sub.status !== 'submitted').length
  // 채점할 답안이 없는 학생(작성 중·미참여)도 빠진 줄 모르고 지나가지 않게 목록 아래에 따로 보여 준다
  const absent = useMemo(() => {
    // 대기실 배정은 시작 전이면 아무도 제출물이 없으므로 미참여로 보지 않는다(AssignmentDashboard와 같은 기준)
    const started = !assignment?.waitingRoomEnabled || assignment.examStartedAt || assignment.makeupEmails?.length
    if (!roster || !submissions || !started) return []
    const emailOf = sub => (sub.rosterEmail || sub.studentEmail || '').toLowerCase()
    const joined = new Set(submissions.map(emailOf))
    const courseNames = Object.fromEntries(getAssignmentClassrooms(assignment).map(c => [c.courseId, c.courseName || '']))
    // 반 고르기는 제출물의 반 이름을 쓰므로, 같은 수업 학생들의 반이 하나뿐이면 그 이름으로 맞춘다
    const classOf = courseId => {
      const names = new Set(entries.filter(e => roster[emailOf(e.sub)]?.courseId === courseId).map(e => e.className))
      return names.size === 1 ? [...names][0] : courseNames[courseId] || ''
    }
    return Object.entries(roster).filter(([email]) => !joined.has(email))
      .map(([email, info]) => ({ email, ...resolveStudentIdentity(info.name || email), className: classOf(info.courseId) }))
      .sort(compareStudentIdentity)
  }, [submissions, entries, assignment, roster])
  const inClass = e => classFilter === 'all' || e.className === classFilter
  const notSubmitted = [
    ...(includeDrafts ? [] : entries.filter(e => e.sub.status !== 'submitted' && inClass(e)).map(e => ({ key: e.sub.id, label: showNames ? `${e.studentNo} ${e.name || '(이름 없음)'}` : e.code, state: '미제출' }))),
    ...absent.filter(inClass).map(e => ({ key: e.email, label: `${e.studentNo} ${e.name}`.trim(), state: '미참여' }))
  ]
  const list = entries.filter(e => (includeDrafts || e.sub.status === 'submitted') && (classFilter === 'all' || e.className === classFilter))

  const sections = useMemo(() => gradableSections(template), [template])
  const sec = sections.find(s => s.id === secId) || null
  const max = Number(sec?.maxScore) || 0
  const rubric = useMemo(() => normalizeRubric(rubrics[secId]), [rubrics, secId])
  const group = sec?.groupId ? groupMap(template).get(sec.groupId) : null

  function gradeOf(sub, sectionId) {
    const local = localRef.current.get(gradeKey(sub.id, sectionId))
    if (local) return local
    const saved = sub.sections?.[sectionId]
    return { score: saved?.score ?? null, checks: saved?.scoreChecks || [] }
  }
  const suggestionOf = (sub, sectionId) => suggestions[sectionId]?.[sub.id] || null
  const firstUngraded = sectionId => list.find(e => gradeOf(e.sub, sectionId).score == null) || list[0]

  // 고른 학생이 목록에 없으면(처음 열 때·필터를 바꿨을 때) 아직 채점하지 않은 첫 학생으로
  const current = list.find(e => e.sub.id === subId) || (sec && firstUngraded(sec.id)) || null
  const currentId = current?.sub.id || ''
  useEffect(() => { if (currentId && currentId !== subId) setSubId(currentId) }, [currentId, subId])
  useEffect(() => { listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }) }, [currentId])
  const position = list.indexOf(current)
  const grade = current && sec ? gradeOf(current.sub, sec.id) : { score: null, checks: [] }
  const checks = validChecks(rubric, max, grade)
  const extra = extraDeduction(rubric, max, grade)
  const suggestion = current && sec ? suggestionOf(current.sub, sec.id) : null
  const pending = grade.score == null ? suggestion : null // 아직 확정하지 않은 제안
  const gradedCount = sectionId => list.filter(e => gradeOf(e.sub, sectionId).score != null).length
  // 학생별 모드: 배점 있는 문항 중 채점한 수, 다음에 채점할 문항
  const scoredSections = sections.filter(s => Number(s.maxScore) > 0)
  const studentGraded = e => scoredSections.filter(s => gradeOf(e.sub, s.id).score != null).length
  const firstUngradedSection = e => scoredSections.find(s => gradeOf(e.sub, s.id).score == null) || sections[0]

  async function store(entry, sectionId, next) {
    const { sub } = entry
    const key = gradeKey(sub.id, sectionId)
    localRef.current.set(key, next)
    setDrawnKey(next.score == null ? '' : key)
    setSavingCount(n => n + 1)
    const total = totalOfScores(sections.map(s => gradeOf(sub, s.id).score))
    // 이미 이유까지 공개한 학생이면 학생 화면의 이유도 같이 바꾼다
    const reason = sub.scoreReleased && sub.gradeReasons
      ? gradeReason(normalizeRubric(rubrics[sectionId]), Number(sections.find(s => s.id === sectionId)?.maxScore) || 0, next)
      : undefined
    try {
      await saveSectionGrade(sub.id, sectionId, next, total, reason)
      setSaveError('')
    } catch (err) {
      console.error('채점 저장 실패:', err)
      setSaveError(`${entry.code} 채점을 저장하지 못했습니다. 다시 눌러 주세요.`)
    } finally {
      if (localRef.current.get(key) === next) localRef.current.delete(key)
      setSavingCount(n => n - 1)
    }
  }

  function record(entry, next) {
    undoRef.current.push({ subId: entry.sub.id, secId: sec.id, before: gradeOf(entry.sub, sec.id), after: next })
    storeGradeHistory(assignmentId, undoRef.current)
    store(entry, sec.id, next)
  }
  function change(next) {
    if (next && current && sec) record(current, next)
  }
  const press = action => { if (current && sec) change(nextGrade(rubric, max, gradeOf(current.sub, sec.id), action)) }

  const acceptSuggestion = () => { if (pending) change({ score: pending.score, checks: pending.checks }) }

  function importSuggestions(found) {
    const next = { ...suggestions }
    for (const [id, bySub] of Object.entries(found)) next[id] = { ...next[id], ...bySub }
    setSuggestions(next)
    storeSuggestions(assignmentId, next)
  }

  // 되돌리기는 지금 보고 있는 학생·문항의 채점만 — 다른 학생 점수가 모르는 사이에 바뀌지 않게
  const findUndo = () => (current && sec ? findUndoIndex(undoRef.current, current.sub.id, sec.id, gradeOf(current.sub, sec.id)) : -1)
  function undo() {
    const index = findUndo()
    if (index < 0) return
    const [last] = undoRef.current.splice(index, 1)
    storeGradeHistory(assignmentId, undoRef.current)
    store(current, sec.id, last.before)
  }

  function selectSection(id) {
    setSecId(id)
    setEditing(false)
    // 학생별 모드는 같은 학생에 머문 채 문항만 옮긴다
    if (!byStudent) setSubId(firstUngraded(id)?.sub.id || '')
  }
  function selectStudent(e) {
    setSubId(e.sub.id)
    if (byStudent) { setSecId(firstUngradedSection(e)?.id || secId); setEditing(false) }
  }
  function changeMode(student) {
    setByStudent(student)
    setEditing(false)
    try { localStorage.setItem(MODE_KEY, student ? 'student' : 'question') } catch { /* 기억 못 해도 쓰는 데는 지장 없음 */ }
    if (student && current) setSecId(firstUngradedSection(current)?.id || secId)
  }
  const secIndex = sections.indexOf(sec)
  const nextSection = sections[secIndex + 1]
  const prevSection = sections[secIndex - 1]
  const atEnd = position === list.length - 1
  const goPrev = () => { if (position > 0) selectStudent(list[position - 1]) }
  const goNext = () => { if (!atEnd) selectStudent(list[position + 1]) }
  // 문항별: 마지막 학생에서 다음 문항의 아직 채점하지 않은 학생으로. 학생별: 마지막 문항에서 다음 학생으로.
  const advance = () => {
    if (byStudent) { if (nextSection) selectSection(nextSection.id); else goNext() }
    else if (!atEnd) goNext()
    else if (nextSection) selectSection(nextSection.id)
  }

  const keyHandler = useRef(null)
  keyHandler.current = e => {
    if (aiOpen || e.ctrlKey || e.metaKey || e.altKey || !current || !sec) return
    if (e.target.closest?.('input, select, textarea, [contenteditable="true"]')) return
    const isArrow = e.code === 'ArrowLeft' || e.code === 'ArrowRight'
    if (e.repeat && !isArrow) return
    // 한글 입력 상태에서도 되도록 글자(key)가 아니라 자판 위치(code)로 본다
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1]
    if (digit) press(digit === '0' ? 'full' : Number(digit))
    else if (e.code === 'KeyX') press('zero')
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') press('minus')
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') press('plus')
    else if (e.code === 'KeyA') acceptSuggestion()
    else if (e.code === 'KeyZ') undo()
    else if (e.code === 'ArrowLeft') goPrev()
    else if (e.code === 'ArrowRight') goNext()
    else if (byStudent && e.code === 'ArrowUp' && prevSection) selectSection(prevSection.id)
    else if (byStudent && e.code === 'ArrowDown' && nextSection) selectSection(nextSection.id)
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (e.target.closest?.('button, a, summary')) return
      advance()
    } else return
    e.preventDefault()
  }
  // ?student=로 왔으면 목록이 준비된 뒤 한 번만 그 학생·아직 채점 안 한 첫 문항으로(미제출이면 미제출 포함을 켠다)
  useEffect(() => {
    if (!startStudent || startedRef.current || !submissions || !template) return
    const entry = entries.find(e => e.sub.id === startStudent)
    if (!entry) return
    startedRef.current = true
    if (entry.sub.status !== 'submitted') setIncludeDrafts(true)
    setClassFilter('all')
    setSubId(entry.sub.id)
    setSecId(firstUngradedSection(entry)?.id || sections[0]?.id || '')
  }) // eslint-disable-line react-hooks/exhaustive-deps
  // 학생별 모드에서 채점 중인 문항이 화면 밖이면 보이게
  useEffect(() => { if (byStudent) activeBlockRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [byStudent, secId, currentId])
  useEffect(() => {
    const onKey = e => keyHandler.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function storeRubric(patch, sectionId = sec.id) {
    setSavingRubric(true)
    try {
      await saveRubric(assignment, sectionId, { ...normalizeRubric(rubrics[sectionId]), ...patch })
      return true
    } catch (err) {
      console.error('채점 기준 저장 실패:', err)
      alert('채점 기준을 저장하지 못했습니다.')
      return false
    } finally {
      setSavingRubric(false)
    }
  }
  async function restoreBaseRubric() {
    if (!window.confirm('이 배정에서 고친 기준을 버리고 문항 세트에 적어 둔 기준을 쓸까요? 이미 매긴 점수는 바뀌지 않습니다.')) return
    setSavingRubric(true)
    setEditing(false)
    try {
      await resetRubric(assignmentId, sec.id)
    } catch (err) {
      console.error('채점 기준 되돌리기 실패:', err)
      alert('채점 기준을 되돌리지 못했습니다.')
    } finally {
      setSavingRubric(false)
    }
  }
  // 다른 배정에는 있고 이 배정에는 없는 기준을 문항 수만큼 한 번에 가져온다
  const importable = sections.filter(s => siblingRubrics[s.id] && !isFilledRubric(rubrics[s.id]))
  async function importSiblingRubrics() {
    setSavingRubric(true)
    setEditing(false)
    try {
      for (const s of importable) await saveRubric(assignment, s.id, normalizeRubric(siblingRubrics[s.id].rubric))
    } catch (err) {
      console.error('채점 기준 가져오기 실패:', err)
      alert('채점 기준을 가져오지 못했습니다.')
    } finally {
      setSavingRubric(false)
    }
  }
  async function shareRubric() {
    if (!window.confirm('이 기준을 문항 세트에 저장할까요?\n\n같은 문항을 쓰는 다른 배정과 앞으로 만들 배정에도 적용됩니다. 기준을 따로 고친 배정과 이미 매긴 점수는 바뀌지 않습니다.')) return
    const id = sec.id
    const shared = normalizeRubric(rubrics[id])
    setSavingRubric(true)
    try {
      await saveTemplateRubric(assignment.templateId, id, shared)
      setBaseRubrics(prev => ({ ...prev, [id]: shared }))
      await resetRubric(assignmentId, id)
    } catch (err) {
      console.error('문항 세트에 기준 저장 실패:', err)
      alert('문항 세트에 저장하지 못했습니다.')
    } finally {
      setSavingRubric(false)
    }
  }
  async function changeRubricMode(mode) {
    const needsItems = hasRubricItems(mode) && !rubric[mode].length
    setEditing(false)
    if (await storeRubric({ mode })) setEditing(needsItems)
  }

  const header = (
    <AppHeader title="채점" subtitle={assignment?.title || ''} onBack={() => navigate(`/admin/assignments/${assignmentId}`)}>
      {assignment && <span className="text-xs text-gray-400" role="status">{savingCount > 0 ? '저장 중...' : '자동 저장'}</span>}
      {assignment && (
        <button type="button" onClick={() => navigate(`/admin/assignments/${assignmentId}/rounds`)}
          title="지금 채점을 보관하고 다시 채점하기, 회차 비교·되돌리기"
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${round > 1 ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
          🔁 {round > 1 ? `${round}차 채점 중` : '채점 회차'}
        </button>
      )}
    </AppHeader>
  )
  if (error) return <div className="min-h-screen bg-canvas">{header}<p className="py-16 text-center text-gray-400">{error}</p></div>
  if (!template || !submissions) {
    return (
      <div className="min-h-screen bg-canvas">
        {header}
        <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /></div>
      </div>
    )
  }

  // 답안만 그리도록 문항 이름·본문을 뺀 섹션. 학생이 문항 위에 필기했을 때만 그 본문을 함께 넘겨 접어서 보여 준다.
  const answer = current && sec ? current.sub.sections?.[sec.id] : null
  const answerTemplate = sec && {
    ...template,
    sections: [{
      ...sec,
      heading: '',
      promptHtml: answer?.promptInk?.items?.length ? sec.promptHtml : '',
      ...(answer?.groupInk?.items?.length ? {} : { groupId: null, groupLabel: '' })
    }]
  }
  // 학생별 모드: 문항 하나의 답(공동 데이터면 모둠 표)
  function answerBody(entry, s) {
    if (s.type === 'dataset') return <TeamDataView design={dataDesign} place={placements[entry.sub.studentUid] || null} studentUid={entry.sub.studentUid} />
    const a = entry.sub.sections?.[s.id]
    const inked = a?.promptInk?.items?.length > 0 || a?.groupInk?.items?.length > 0
    if (isBlankAnswer(s, a) && !inked) return <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-3 text-center text-sm text-gray-500">답을 작성하지 않았습니다</p>
    return (
      <AnnotatedAnswer
        key={gradeKey(entry.sub.id, s.id)}
        usesSections
        template={{ ...template, sections: [{ ...s, heading: '', promptHtml: a?.promptInk?.items?.length ? s.promptHtml : '', ...(a?.groupInk?.items?.length ? {} : { groupId: null, groupLabel: '' }) }] }}
        submission={entry.sub}
        experimentResult={experimentOf(entry.sub.studentUid)}
      />
    )
  }
  const currentKey = current && sec ? gradeKey(current.sub.id, sec.id) : ''
  const items = hasRubricItems(rubric.mode) ? rubric[rubric.mode] : []
  const pendingItems = pending?.checks.length ? `${rubric.mode === 'deductions' ? '감점' : '충족'}: ${items.filter(c => pending.checks.includes(c.id)).map(c => c.text).join(', ')}` : ''
  const aiSections = sections.filter(isAiGradable)
  const done = sec ? gradedCount(sec.id) : 0
  const isBlank = e => isBlankAnswer(sec, e.sub.sections?.[sec.id])
  // 아직 쓰고 있을 수 있는 미제출 학생은 한꺼번에 0점 주지 않는다
  const blankUngraded = sec && max > 0 ? list.filter(e => e.sub.status === 'submitted' && isBlank(e) && gradeOf(e.sub, sec.id).score == null) : []
  function zeroBlanks() {
    if (!window.confirm(`이 문항에 답을 쓰지 않은 ${blankUngraded.length}명에게 0점을 줄까요? (${blankUngraded.map(e => e.code).join(', ')})\n이미 점수가 있는 학생은 바뀌지 않습니다.`)) return
    for (const entry of blankUngraded) record(entry, { score: 0, checks: [] })
  }
  const blankCount = sec ? list.filter(isBlank).length : 0
  const doneStudents = list.filter(e => studentGraded(e) === scoredSections.length).length
  const tone = on => (on ? 'border-red-400 bg-red-50 text-red-700' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50')
  const bigClass = on => `flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-bold transition-colors disabled:opacity-40 ${tone(on)}`

  return (
    // 마우스로 누른 버튼에 포커스가 남으면 Enter가 '다음 학생' 대신 그 버튼을 다시 누르므로 포커스를 푼다
    <div className="min-h-screen bg-canvas" onClick={e => { if (e.detail > 0 && e.target.closest('button, summary')) document.activeElement?.blur() }}>
      {header}
      <main className="mx-auto max-w-7xl p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="mr-1 flex rounded-full border border-gray-200 bg-white p-0.5 text-xs font-semibold" role="group" aria-label="채점 순서">
            {[[false, '문항별'], [true, '학생별']].map(([v, label]) => (
              <button key={label} onClick={() => changeMode(v)} aria-pressed={byStudent === v} title={v ? '한 학생의 답안 전체를 이어 보며 채점' : '한 문항을 여러 학생 차례로 채점'}
                className={`rounded-full px-3 py-1 ${byStudent === v ? 'bg-gray-800 text-white' : 'text-gray-500 hover:text-gray-800'}`}>{label}</button>
            ))}
          </div>
          {sections.map(s => (
            <button
              key={s.id}
              onClick={() => selectSection(s.id)}
              aria-pressed={s.id === secId}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${s.id === secId ? 'bg-indigo-600 text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
            >
              {s.heading || s.groupLabel || '섹션'} <span className="font-normal opacity-70">{byStudent ? (Number(s.maxScore) > 0 ? `${s.maxScore}점` : '') : `${gradedCount(s.id)}/${list.length}`}</span>
            </button>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-gray-600">
            {classNames.length > 1 && (
              <select value={classFilter} onChange={e => { setClassFilter(e.target.value); e.target.blur() }} className="rounded-lg border border-gray-200 bg-white px-2 py-1.5" aria-label="반 고르기">
                <option value="all">모든 반</option>
                {classNames.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            {draftCount > 0 && (
              <label className="flex items-center gap-1.5" title="작성 중인 학생이 답안을 고치면 점수가 지워질 수 있습니다">
                <input type="checkbox" checked={includeDrafts} onChange={e => { setIncludeDrafts(e.target.checked); e.target.blur() }} />
                미제출 {draftCount}명 포함
              </label>
            )}
            {sec && current && (
              <button
                onClick={() => setAiOpen(true)}
                disabled={!aiSections.length}
                title={aiSections.length ? '답안을 파일로 받아 평소 쓰는 AI로 채점 제안을 받습니다' : '글로 답하고 배점이 있는 문항이 없어 쓸 수 없습니다'}
                className="order-last rounded-lg border border-indigo-200 bg-white px-3 py-1.5 font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 disabled:opacity-40"
              >
                ✏️ AI 채점 연계
              </button>
            )}
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={showNames} onChange={e => { setShowNames(e.target.checked); e.target.blur() }} />
              이름 보기
            </label>
          </div>
        </div>

        {saveError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{saveError}</p>}

        {!sec ? (
          <p className="py-16 text-center text-gray-400">채점할 문항이 없습니다.</p>
        ) : !current ? (
          <p className="py-16 text-center text-gray-400">채점할 제출물이 없습니다.{draftCount > 0 && !includeDrafts ? ' 아직 제출하지 않은 학생은 위의 미제출 포함을 켜면 보입니다.' : ''}</p>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[210px_minmax(0,1fr)_300px]">
            <section aria-label="학생" className="lg:sticky lg:top-20">
              <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
                <div className="h-full bg-red-500 transition-all" style={{ width: `${((byStudent ? doneStudents : done) / list.length) * 100}%` }} />
              </div>
              {byStudent
                ? <p className="mb-2 mt-1 text-xs text-gray-500">{doneStudents === list.length ? '모든 학생을 다 채점했어요' : `${list.length - doneStudents}명 남음`}</p>
                : <p className="mb-2 mt-1 text-xs text-gray-500">{done === list.length ? '이 문항을 모두 채점했어요' : `${list.length - done}명 남음`}{blankCount > 0 && ` · 답 없음 ${blankCount}명`}</p>}
              {!byStudent && blankUngraded.length > 0 && (
                <button onClick={zeroBlanks} className="mb-2 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">답 없음 {blankUngraded.length}명 모두 0점</button>
              )}
              <div ref={listRef} className="grid max-h-[65vh] grid-cols-2 gap-1.5 overflow-y-auto p-0.5 lg:grid-cols-1">
                {byStudent && list.map(e => {
                  const n = studentGraded(e)
                  const active = e === current
                  const sum = totalOfScores(sections.map(s => gradeOf(e.sub, s.id).score))
                  return (
                    <button
                      key={e.sub.id}
                      onClick={() => selectStudent(e)}
                      aria-current={active}
                      className={`flex h-10 items-center justify-between gap-2 rounded-xl border bg-white px-3 text-sm ${active ? 'border-indigo-600 font-bold text-indigo-700 ring-1 ring-indigo-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                    >
                      <span className="mr-auto truncate">{showNames ? `${e.studentNo} ${e.name || '(이름 없음)'}` : e.code}</span>
                      {n === scoredSections.length
                        ? <b className="shrink-0 tabular-nums text-red-600">{sum}점</b>
                        : <span className={`shrink-0 text-[11px] tabular-nums ${n ? 'text-amber-600' : 'text-gray-400'}`}>{n}/{scoredSections.length}</span>}
                    </button>
                  )
                })}
                {!byStudent && list.map(e => {
                  const score = gradeOf(e.sub, sec.id).score
                  const hint = score == null ? suggestionOf(e.sub, sec.id) : null
                  const active = e === current
                  return (
                    <button
                      key={e.sub.id}
                      onClick={() => setSubId(e.sub.id)}
                      aria-current={active}
                      className={`flex h-10 items-center justify-between gap-2 rounded-xl border bg-white px-3 text-sm ${active ? 'border-indigo-600 font-bold text-indigo-700 ring-1 ring-indigo-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                    >
                      <span className="mr-auto truncate">{showNames ? `${e.studentNo} ${e.name || '(이름 없음)'}` : e.code}</span>
                      {isBlank(e) && <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-500">답 없음</span>}
                      {max > 0
                        ? <RedMark score={hint ? hint.score : score} pencil={Boolean(hint)} max={max} seed={gradeKey(e.sub.id, sec.id)} size={22} />
                        : score != null && <b className="text-red-600">{score}</b>}
                    </button>
                  )
                })}
              </div>
              {notSubmitted.length > 0 && (
                <details open className="mt-3 text-xs text-gray-500">
                  <summary className="cursor-pointer select-none">채점할 답안 없음 {notSubmitted.length}명</summary>
                  <ul className="mt-1.5 max-h-[25vh] space-y-1 overflow-y-auto">
                    {notSubmitted.map(e => (
                      <li key={e.key} className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-gray-200 px-3 py-1.5">
                        <span className="truncate">{e.label}</span>
                        <span className="shrink-0">{e.state}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            {byStudent ? (
            <section className={`${cardClass} sm:p-6`}>
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-200 pb-3">
                <h2 className="text-sm font-bold text-indigo-700">{showNames ? `${current.studentNo} ${current.name || '(이름 없음)'}` : current.code} 답안 전체</h2>
                <span className="text-xs tabular-nums text-gray-500">채점 {studentGraded(current)}/{scoredSections.length} · 합계 <b className="text-red-600">{totalOfScores(sections.map(s => gradeOf(current.sub, s.id).score)) ?? 0}</b> / {maxTotal(template)}점</span>
              </div>
              <div className="space-y-3">
                {sections.map((s, i) => {
                  const on = s.id === secId
                  const m = Number(s.maxScore) || 0
                  const g = gradeOf(current.sub, s.id)
                  const hint = g.score == null ? suggestionOf(current.sub, s.id) : null
                  const groupKey = s.groupId || s.groupLabel
                  const showGroup = groupKey && groupKey !== (sections[i - 1]?.groupId || sections[i - 1]?.groupLabel)
                  return (
                    <React.Fragment key={s.id}>
                      {showGroup && <h3 className="pt-2 text-xs font-bold text-gray-500">{s.groupLabel || groupMap(template).get(s.groupId)?.label}</h3>}
                      <div
                        ref={on ? activeBlockRef : null}
                        onClick={() => { if (!on) selectSection(s.id) }}
                        className={`scroll-mt-24 rounded-xl border p-4 transition-colors ${on ? 'border-indigo-500 ring-1 ring-indigo-500' : 'cursor-pointer border-gray-200 hover:border-gray-300'}`}
                      >
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className={`text-sm font-bold ${on ? 'text-indigo-700' : 'text-gray-800'}`}>{s.heading || s.groupLabel || '섹션'}{m > 0 && <span className="ml-1.5 text-xs font-medium text-gray-400">{m}점</span>}</p>
                            {on && s.guidance && <p className="mt-0.5 whitespace-pre-wrap text-xs text-gray-500">{s.guidance}</p>}
                          </div>
                          {m > 0 && (
                            <span className="flex shrink-0 items-center gap-1.5 text-sm tabular-nums">
                              <RedMark score={hint ? hint.score : g.score} pencil={Boolean(hint)} max={m} seed={gradeKey(current.sub.id, s.id)} size={30} />
                              <b className={g.score == null ? 'text-gray-300' : 'text-red-600'}>{g.score ?? (hint ? `${hint.score}?` : '—')}</b>
                            </span>
                          )}
                        </div>
                        {on && s.promptHtml && (
                          <details className="mb-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">
                            <summary className="cursor-pointer select-none">문항 보기</summary>
                            <div className="mt-2"><QuestionText html={s.promptHtml} /></div>
                          </details>
                        )}
                        {answerBody(current, s)}
                      </div>
                    </React.Fragment>
                  )
                })}
              </div>
              <div className="mt-5 flex justify-between gap-2">
                <button onClick={goPrev} disabled={position <= 0} className={secondaryBtn}>← 이전 학생</button>
                <button onClick={advance} disabled={atEnd && !nextSection} className={secondaryBtn}>{nextSection ? '다음 문항 ↓' : '다음 학생 →'}</button>
              </div>
            </section>
            ) : (
            <section className={`${cardClass} sm:p-6`}>
              <div className="mb-5 border-b border-gray-200 pb-4">
                <h2 className="mb-1 text-sm font-bold text-indigo-700">
                  {sec.heading || sec.groupLabel || '섹션'}
                  {max > 0 && <span className="ml-1.5 font-medium text-gray-400">{max}점</span>}
                </h2>
                {group?.promptHtml && (
                  <details className="mb-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">
                    <summary className="cursor-pointer select-none">{group.label} 공통 내용 보기</summary>
                    <div className="mt-2"><QuestionText key={group.id} html={group.promptHtml} /></div>
                  </details>
                )}
                <QuestionText key={sec.id} html={sec.promptHtml} />
                {sec.guidance && <p className="whitespace-pre-wrap text-xs text-gray-500">{sec.guidance}</p>}
              </div>
              <div className="grid min-h-[220px] gap-5 sm:grid-cols-[130px_minmax(0,1fr)]">
                <div className="relative h-[150px] w-[130px]">
                  <RedMark key={`${currentKey}${grade.score}`} score={pending ? pending.score : grade.score} pencil={Boolean(pending)} max={max} seed={currentKey} size={120} animate={drawnKey === currentKey} />
                  {grade.score != null && <span className="red-score absolute bottom-0 right-0 text-5xl leading-none">{grade.score}</span>}
                  {pending && <span className="red-score red-score--pencil absolute bottom-0 right-0 text-4xl leading-none">{pending.score}<span className="font-sans text-xl">?</span></span>}
                </div>
                <div>
                  {sec.type === 'dataset' ? (
                    <TeamDataView design={dataDesign} place={placements[current.sub.studentUid] || null} studentUid={current.sub.studentUid} />
                  ) : <>
                  {isBlank(current) && <p className="mb-3 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center text-sm font-semibold text-gray-500">이 문항에 답을 작성하지 않았습니다</p>}
                  {/* 답이 없어도 문항 위에 남긴 풀이 필기는 보여 준다 */}
                  {(!isBlank(current) || answer?.promptInk?.items?.length > 0 || answer?.groupInk?.items?.length > 0) && (
                    <AnnotatedAnswer
                      key={currentKey}
                      usesSections
                      template={answerTemplate}
                      submission={current.sub}
                      experimentResult={experimentResults[current.sub.studentUid] || teamResults[current.sub.studentUid]}
                    />
                  )}
                  </>}
                </div>
              </div>
              <div className="mt-5 flex justify-between gap-2">
                <button onClick={goPrev} disabled={position <= 0} className={secondaryBtn}>← 이전 학생</button>
                <button onClick={advance} disabled={atEnd && !nextSection} className={secondaryBtn}>{atEnd && nextSection ? '다음 문항 →' : '다음 학생 →'}</button>
              </div>
            </section>
            )}

            <aside className="space-y-4 lg:sticky lg:top-20">
              <div className={`${cardClass} space-y-2`}>
                <h2 className="text-sm font-bold text-gray-700">{showNames ? current.name || current.code : current.code} 채점{byStudent && <span className="ml-1.5 font-medium text-indigo-600">· {sec.heading || sec.groupLabel || '섹션'}</span>}</h2>
                {suggestion && (pending ? (
                  <button onClick={acceptSuggestion} className="flex w-full items-start gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-gray-100">
                    <Key>A</Key>
                    <span className="min-w-0 flex-1"><b>AI 제안</b> {suggestion.reason}{pendingItems && <span className="block text-xs text-gray-500">{pendingItems}</span>}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">{suggestion.score}점</span>
                  </button>
                ) : (
                  <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">AI 제안은 {suggestion.score}점 {suggestion.reason && `· ${suggestion.reason}`}</p>
                ))}
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => press('full')} disabled={!(max > 0)} aria-pressed={max > 0 && grade.score === max} className={bigClass(max > 0 && grade.score === max)}>○ 만점 <Key>0</Key></button>
                  <button onClick={() => press('zero')} aria-pressed={grade.score === 0} className={bigClass(grade.score === 0)}>／ 0점 <Key>X</Key></button>
                </div>
                {!editing && items.map((it, i) => {
                  const on = isCheckMode(rubric.mode) ? checks.includes(it.id) : grade.score === it.points
                  return (
                    <button key={it.id} onClick={() => press(i + 1)} aria-pressed={on} className={`flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${tone(on)}`}>
                      <Key>{i + 1}</Key>
                      <span className="min-w-0 flex-1">{it.text}</span>
                      <span className="whitespace-nowrap font-bold tabular-nums">{{ criteria: '+', deductions: '−' }[rubric.mode] || ''}{it.points}점</span>
                    </button>
                  )
                })}
                {(rubric.mode === 'deductions' || rubric.mode === 'num') && max > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => press('minus')} className={`${secondaryBtn} px-2`}>−0.5점 <Key>−</Key></button>
                    <button onClick={() => press('plus')} className={`${secondaryBtn} px-2`}>+0.5점 <Key>+</Key></button>
                  </div>
                )}
                {extra > 0 && <p className="text-xs text-gray-500">{checks.length ? '고른 항목 말고 ' : ''}{extra}점을 더 뺐습니다.</p>}
                {rubric.mode === 'num' && (
                  <ScoreInput key={`${currentKey}${grade.score}`} score={grade.score} max={max} onCommit={score => change({ score, checks: [] })} onEnter={advance} />
                )}
                {!(max > 0) && <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">배점이 없는 문항이라 만점과 동그라미 표시를 쓸 수 없습니다. 문항 편집에서 배점을 넣어 주세요.</p>}
                <button onClick={undo} disabled={findUndo() < 0} className={`${secondaryBtn} w-full`}>되돌리기 <Key>Z</Key></button>
              </div>

              <div className={`${cardClass} space-y-2`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-gray-700">이 문항의 채점 방식</h2>
                  {hasRubricItems(rubric.mode) && !editing && (
                    <button onClick={() => setEditing(true)} className="text-xs font-medium text-indigo-600 hover:text-indigo-800">기준 편집</button>
                  )}
                </div>
                {rubricError ? (
                  <p className="text-xs text-red-600">채점 기준을 불러오지 못했습니다. 점수 직접 입력은 쓸 수 있습니다.</p>
                ) : (
                  <>
                    <select value={rubric.mode} disabled={savingRubric} onChange={e => { changeRubricMode(e.target.value); e.target.blur() }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm" aria-label="채점 방식">
                      {Object.entries(RUBRIC_MODES).map(([id, m]) => <option key={id} value={id}>{m.label}</option>)}
                    </select>
                    <p className="text-xs text-gray-400">{RUBRIC_MODES[rubric.mode].help}</p>
                    {!editing && importable.some(s => s.id === sec.id) && (
                      <div className="space-y-1.5 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-gray-700">
                        <p>같은 문항을 쓴 <b>{siblingRubrics[sec.id].title}</b> 배정에 채점 기준이 있습니다.</p>
                        <button onClick={importSiblingRubrics} disabled={savingRubric} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
                          {importable.length > 1 ? `기준 없는 ${importable.length}문항 모두 가져오기` : '기준 가져오기'}
                        </button>
                      </div>
                    )}
                    {!editing && ownRubrics[sec.id] && isFilledRubric(rubric) && (
                      <p className="text-xs text-gray-500">
                        이 배정에만 적용되는 기준입니다.
                        {template.createdBy === user.uid && <button onClick={shareRubric} disabled={savingRubric} className="ml-2 font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-40">문항 세트에 저장</button>}
                        {baseRubrics[sec.id] && <button onClick={restoreBaseRubric} disabled={savingRubric} className="ml-2 font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-40">문항 세트 기준으로 되돌리기</button>}
                      </p>
                    )}
                    {baseRubrics[sec.id] && !editing && (ownRubrics[sec.id] ? !isFilledRubric(rubric) && (
                      <p className="text-xs text-gray-500">
                        <button onClick={restoreBaseRubric} disabled={savingRubric} className="font-medium text-indigo-600 hover:text-indigo-800">문항 세트 기준으로 되돌리기</button>
                      </p>
                    ) : <p className="text-xs text-gray-500">문항 세트에 적어 둔 기준입니다. 여기서 고치면 이 배정에만 적용됩니다.</p>)}
                    {rubric.aiNote && (
                      <details open className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
                        <summary className="cursor-pointer select-none font-semibold">모범답안</summary>
                        <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed">{rubric.aiNote}</p>
                      </details>
                    )}
                    {editing && (
                      <RubricEditor
                        key={`${sec.id}${rubric.mode}`}
                        mode={rubric.mode}
                        items={items}
                        max={max}
                        saving={savingRubric}
                        onCancel={() => setEditing(false)}
                        onSave={async rows => { if (await storeRubric({ [rubric.mode]: rows })) setEditing(false) }}
                      />
                    )}
                  </>
                )}
              </div>

              <div className={`${cardClass} grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs text-gray-500`}>
                <span><Key>0</Key></span><span>만점, 한 번 더 누르면 지움</span>
                <span><Key>1</Key> ~ <Key>9</Key></span><span>기준에 따른 점수</span>
                <span><Key>−</Key> <Key>+</Key></span><span>0.5점씩 빼기 / 더하기</span>
                <span><Key>X</Key></span><span>0점, 한 번 더 누르면 지움</span>
                <span><Key>Enter</Key></span><span>{byStudent ? '다음 문항 (마지막이면 다음 학생)' : '다음 학생'}</span>
                <span><Key>←</Key> <Key>→</Key></span><span>이전 학생 / {byStudent ? '다음 학생' : '건너뛰기'}</span>
                {byStudent && <><span><Key>↑</Key> <Key>↓</Key></span><span>이전 문항 / 다음 문항</span></>}
                <span><Key>A</Key></span><span>AI 제안대로</span>
                <span><Key>Z</Key></span><span>이 학생 채점 되돌리기</span>
              </div>
            </aside>
          </div>
        )}
      </main>
      {aiOpen && (
        <AiGradingDialog
          title={assignment.title || '평가'}
          template={template}
          sections={aiSections}
          rubrics={rubrics}
          notesLocked={rubricError}
          entries={list}
          allNames={allNames}
          isWaiting={(e, sectionId) => gradeOf(e.sub, sectionId).score == null && !suggestionOf(e.sub, sectionId)}
          onSaveNote={(sectionId, aiNote) => storeRubric({ aiNote }, sectionId)}
          onImport={importSuggestions}
          onClose={() => setAiOpen(false)}
          design={dataDesign}
          placements={placements}
          experimentOf={experimentOf}
          showNames={showNames}
          currentSubId={current?.sub.id || ''}
        />
      )}
    </div>
  )
}

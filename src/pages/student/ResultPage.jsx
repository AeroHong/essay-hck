import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { getAssignment, getSubmission } from '../../services/essay.js'
import { getTemplate } from '../../services/reportTemplates.js'
import { loadRubrics } from '../../services/rubrics.js'
import { subscribeExperimentResult } from '../../services/experiments.js'
import { subscribeFeedback } from '../../services/feedback.js'
import { finalTotal, gradableSections, gradeReasons, isGradingEnabled, showsGradeReasons, totalOfScores } from '../../utils/grading.js'
import { renderMathInElement } from '../../utils/mathExpression.js'
import AccountSwitcher from '../../components/AccountSwitcher.jsx'
import AnnotatedAnswer from '../../components/feedback/AnnotatedAnswer.jsx'
import SectionsBody from '../../components/grading/SectionsBody.jsx'
import { LogoMark } from '../../components/brand/Logo.jsx'

/**
 * 채점 결과 보기 — 결과 메일의 [내 답안에서 확인하기]가 여는 화면. 읽기만 하고, 작성 화면(EssayWritePage)과 달리
 * 제출물을 새로 만들지 않는다. 주소에 학생 uid가 있어, 담당 교사가 열면 그 학생에게 보일 화면을 미리 본다.
 * 볼 수 있는 사람은 firestore.rules가 정한다(본인, 담당 교사).
 */
export default function ResultPage() {
  const { assignmentId, uid } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const bodyRef = useRef(null)
  const [data, setData] = useState(null) // {assignment, template, submission, reasons}
  const [problem, setProblem] = useState('') // '' | 'account' | 'missing' | 'hidden' | 'error'
  const [experimentResult, setExperimentResult] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [view, setView] = useState('result') // 'result' | 'feedback'

  useEffect(() => {
    let cancelled = false
    setData(null)
    setProblem('')
    async function load() {
      const [assignment, submission] = await Promise.all([getAssignment(assignmentId), getSubmission(`${assignmentId}__${uid}`)])
      const template = assignment?.templateId ? await getTemplate(assignment.templateId) : null
      if (cancelled) return
      if (!submission || !template || !isGradingEnabled(assignment)) { setProblem(assignment && !submission && uid !== user.uid ? 'account' : 'missing'); return }
      if (!submission.scoreReleased && uid === user.uid) { setProblem('hidden'); return }
      // 공개 전에 교사가 미리 볼 때는 이유가 아직 제출물에 없으므로 기준에서 바로 만든다
      const reasons = submission.scoreReleased
        ? submission.gradeReasons
        : showsGradeReasons(assignment) ? gradeReasons(template, await loadRubrics(assignment), submission) : null
      if (!cancelled) setData({ assignment, template, submission: { ...submission, gradeReasons: reasons } })
    }
    load().catch(err => {
      console.error('채점 결과 조회 실패:', err)
      if (!cancelled) setProblem(err.code === 'permission-denied' ? 'account' : 'error')
    })
    return () => { cancelled = true }
  }, [assignmentId, uid, user])

  const hasExperiment = Boolean(data?.assignment.experiment)
  useEffect(() => (hasExperiment ? subscribeExperimentResult(assignmentId, uid, setExperimentResult) : undefined), [hasExperiment, assignmentId, uid])

  const feedbackReleased = Boolean(data?.submission.feedbackReleased)
  useEffect(() => (feedbackReleased ? subscribeFeedback(`${assignmentId}__${uid}`, setFeedback) : undefined), [feedbackReleased, assignmentId, uid])
  const notes = (feedbackReleased && feedback?.released && feedback.notes) || []

  useLayoutEffect(() => {
    if (data && view === 'result' && bodyRef.current) renderMathInElement(bodyRef.current)
  }, [data, view, experimentResult])

  const header = title => (
    <header className="sticky top-0 z-10 flex min-h-[60px] items-center gap-3 border-b border-slate-200/80 bg-white/95 px-4 py-2.5 backdrop-blur">
      <LogoMark size={30} className="shrink-0" />
      <div className="min-w-0">
        <h1 className="truncate text-base font-extrabold tracking-tight text-gray-900">{title}</h1>
        <div className="text-xs text-gray-500"><AccountSwitcher user={user} /></div>
      </div>
    </header>
  )

  if (problem) {
    const [title, text] = {
      account: ['이 계정으로는 볼 수 없습니다', '답안을 작성한 계정으로 로그인해야 합니다. 위쪽의 계정 이름을 눌러 다른 계정으로 바꿔 주세요.'],
      missing: ['채점 결과를 찾지 못했습니다', '메일의 주소가 맞는지 확인하고, 계속 안 보이면 담당 선생님께 문의하세요.'],
      hidden: ['아직 결과가 공개되지 않았습니다', '선생님이 점수를 공개하면 이 화면에서 볼 수 있습니다.'],
      error: ['결과를 불러오지 못했습니다', '인터넷 연결을 확인하고 새로고침해 주세요.']
    }[problem]
    return (
      <div className="min-h-screen bg-canvas">
        {header('채점 결과')}
        <main className="mx-auto max-w-md px-4 py-20 text-center">
          <h2 className="text-lg font-bold text-gray-800">{title}</h2>
          <p className="mt-2 text-sm text-gray-600">{text}</p>
        </main>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" role="status" aria-label="불러오는 중" />
      </div>
    )
  }

  const { assignment, template, submission } = data
  const scored = gradableSections(template).filter(s => Number(s.maxScore) > 0)
  const { total, raw, raised } = finalTotal(assignment, template, submission, totalOfScores(scored.map(s => submission.sections?.[s.id]?.score)))
  const totalMax = totalOfScores(scored.map(s => Number(s.maxScore)))
  const isPreview = uid !== user.uid

  return (
    <div className="min-h-screen bg-canvas">
      {header(assignment.title || '채점 결과')}
      {isPreview && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span>교사 미리보기 — 학생에게 이렇게 보입니다.{!submission.scoreReleased && ' 아직 점수를 공개하지 않아 학생은 볼 수 없습니다.'}</span>
          <button type="button" onClick={() => navigate(`/admin/assignments/${assignmentId}`)} className="font-semibold underline">대시보드로</button>
        </div>
      )}
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-6 py-4">
          <p className="text-sm text-gray-700"><b className="text-base text-gray-900">{submission.studentName || '이름 없음'}</b> 학생의 채점 결과</p>
          <div className="text-right text-sm text-gray-600">
            <p>총점 <b className="text-3xl text-red-600 tabular-nums">{total ?? '—'}</b> / {totalMax}점</p>
            {raised && <p className="text-xs text-gray-500">문항 점수 합 {raw}점, 기본점수 {total}점 적용</p>}
          </div>
        </section>
        {notes.length > 0 && (
          <div className="flex gap-2">
            {[['result', '점수와 답안'], ['feedback', `선생님 피드백 ${notes.length}개`]].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${view === id ? 'bg-indigo-600 text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>{label}</button>
            ))}
          </div>
        )}
        {view === 'feedback' && notes.length > 0 ? (
          <section className="rounded-2xl border border-gray-200 bg-white p-6">
            <AnnotatedAnswer usesSections template={template} submission={submission} content={feedback?.baseline || null} experimentResult={experimentResult} notes={notes} />
          </section>
        ) : (
          <section key="result" ref={bodyRef} className="rounded-2xl border border-gray-200 bg-white p-6">
            {/* 문항 id만으로 모양을 정해 메일 속 색연필 표시와 같게 그린다 */}
            <SectionsBody template={template} sub={submission} includePrompts includeScore experimentResult={experimentResult} markSeed={sec => sec.id} markSize={56} />
          </section>
        )}
      </main>
    </div>
  )
}

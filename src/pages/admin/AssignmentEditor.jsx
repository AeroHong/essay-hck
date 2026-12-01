import React, { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { listPassages, getAssignment, createAssignment, updateAssignment } from '../../services/essay.js'
import { listTemplates, getTemplateKind, TEMPLATE_KIND_QUESTION_SET } from '../../services/reportTemplates.js'
import { hasClassroomConfig, signInToClassroom, listMyCourses, createCourseWork, getClassroomErrorMessage } from '../../services/classroom.js'
import { nowForDatetimeLocal } from '../../utils/datetimeLocal.js'
import { EXPERIMENT_MODES } from '../../services/experiments.js'
import AppHeader from '../../components/brand/AppHeader.jsx'
import DesignEditor, { normalizeDesign, toEditorDesign } from '../../components/data/DesignEditor.jsx'
import { DESIGN_PRESETS, validateDesign } from '../../utils/dataCollection.js'

/** <input type="datetime-local">의 min 속성용 — 지금 이 순간을 로컬 시간대 "YYYY-MM-DDTHH:mm"로. */
export default function AssignmentEditor() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { assignmentId } = useParams()
  const isEdit = Boolean(assignmentId)
  // 배정 복제: /admin/assignments/new?from=<원본 id> — 원본 설정으로 채운 "새 배정" 화면을 연다.
  // 저장해야만 새 배정이 생기고, Classroom 게시(예약 포함)도 여기서 새로 고른다. 게시 연결·
  // 평가 시작 여부·제출물은 복사하지 않는다(새 반/새 회차용이라).
  const [searchParams] = useSearchParams()
  const copyFromId = isEdit ? null : searchParams.get('from')
  const isCopy = Boolean(copyFromId)
  const [responseType, setResponseType] = useState('essay')
  const [calculatorEnabled, setCalculatorEnabled] = useState(false)
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(false)
  const [passages, setPassages] = useState([])
  const [passageId, setPassageId] = useState('')
  const [templates, setTemplates] = useState([])
  const [templateId, setTemplateId] = useState('')
  const [title, setTitle] = useState('')
  const [dueAtStr, setDueAtStr] = useState('')
  const [wordLimit, setWordLimit] = useState('')
  const [timeLimitMinutes, setTimeLimitMinutes] = useState('')
  const [focusGuardEnabled, setFocusGuardEnabled] = useState(true)
  // 실험 연결(Motion Tracker) — 학생이 작성 화면에서 분석 앱으로 갔다가 돌아오므로 화면 이탈
  // 감지와는 함께 쓸 수 없다(분석하는 동안이 모두 이탈로 잡힌다). 켜면 저장 시 감지를 끈다.
  const [experimentEnabled, setExperimentEnabled] = useState(false)
  const [experimentMode, setExperimentMode] = useState('free')
  const [experimentRequired, setExperimentRequired] = useState(true)
  // 공동 데이터 수집 — 모둠이 함께 측정값을 모으는 실험 설계(utils/dataCollection.js). 배정 문서의
  // dataCollection.design에 저장하고, 반별 측정 데이터는 essayDataSets에 따로 쌓인다.
  const [dataEnabled, setDataEnabled] = useState(false)
  const [dataDesign, setDataDesign] = useState(() => toEditorDesign(DESIGN_PRESETS.pendulum.design))
  const [status, setStatus] = useState('open')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(isEdit || isCopy)
  const [accessDenied, setAccessDenied] = useState(false)

  // Classroom 연동 상태 — 배정 저장 "후"가 아니라 만드는 화면에서 바로 설정한다. 이렇게 해야
  // 예약 게시(state: DRAFT + scheduledTime)를 배정 생성과 한 번에 할 수 있다 — 저장부터 하고
  // 나중에 따로 게시하면 "지금 게시"만 가능하고 예약은 애초에 걸 수 없다.
  const [classroomEnabled, setClassroomEnabled] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [courses, setCourses] = useState(null)
  // 여러 수업(반)에 동시 게시할 수 있게 체크박스 다중 선택으로 관리한다.
  const [selectedCourseIds, setSelectedCourseIds] = useState([])
  const [publishMode, setPublishMode] = useState('now') // 'now' | 'scheduled'
  const [scheduledAtStr, setScheduledAtStr] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [classroomError, setClassroomError] = useState('')

  useEffect(() => {
    async function load() {
      try {
        const [passageList, templateList, assignment] = await Promise.all([
          listPassages(user.uid),
          listTemplates(user.uid),
          isEdit || isCopy ? getAssignment(isEdit ? assignmentId : copyFromId) : Promise.resolve(null)
        ])
        // 본인이 만든 배정만 수정할 수 있다 — URL을 직접 알아도 남의 배정은 열리지 않게
        // 화면에서도 막는다(저장 시도 시 firestore.rules가 어차피 막지만, 편집 가능한 것처럼
        // 보이다 저장에서만 실패하는 건 혼란스럽다).
        if (assignment && assignment.createdBy !== user.uid) {
          setAccessDenied(true)
          return
        }
        // 복제할 때 원본이 보관(비활성)된 지문·양식을 쓰고 있어도 그대로 고를 수 있게 남겨둔다.
        const keepPassageId = assignment?.passageId
        const keepTemplateId = assignment?.templateId
        const availablePassages = isEdit ? passageList : passageList.filter(p => p.active || p.id === keepPassageId)
        const availableTemplates = isEdit ? templateList : templateList.filter(t => t.active || t.id === keepTemplateId)
        setPassages(availablePassages)
        setTemplates(availableTemplates)
        if (assignment) {
          const dueDate = assignment.dueAt?.toDate?.() || null
          setResponseType(assignment.responseType || 'essay')
          setCalculatorEnabled(!!assignment.calculatorEnabled)
          setWaitingRoomEnabled(!!assignment.waitingRoomEnabled)
          setPassageId(assignment.passageId || '')
          setTemplateId(assignment.templateId || '')
          setTitle(isCopy ? `${assignment.title || '(제목 없음)'} (복사본)` : (assignment.title || ''))
          setDueAtStr(dueDate ? [dueDate.getFullYear(), String(dueDate.getMonth() + 1).padStart(2, '0'), String(dueDate.getDate()).padStart(2, '0')].join('-') : '')
          setWordLimit(assignment.wordLimit ?? '')
          setTimeLimitMinutes(assignment.timeLimitMinutes ?? '')
          setFocusGuardEnabled(assignment.focusGuardEnabled !== false)
          setExperimentEnabled(Boolean(assignment.experiment))
          if (assignment.experiment) {
            setExperimentMode(assignment.experiment.mode || 'free')
            setExperimentRequired(assignment.experiment.required !== false)
          }
          if (assignment.dataCollection?.design) {
            setDataEnabled(true)
            setDataDesign(toEditorDesign(assignment.dataCollection.design))
          }
          if (!isCopy) setStatus(assignment.status || 'open')
        } else if (!isEdit) {
          if (availablePassages.length) setPassageId(availablePassages[0].id)
          if (availableTemplates.length) setTemplateId(availableTemplates[0].id)
        }
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [assignmentId, isEdit, copyFromId, user])

  async function handleConnectClassroom() {
    setClassroomError('')
    setConnecting(true)
    try {
      await signInToClassroom()
      const list = await listMyCourses()
      setCourses(list)
      if (list.length) setSelectedCourseIds([list[0].id])
    } catch (err) {
      console.error('Classroom 연결 실패:', err)
      setClassroomError(getClassroomErrorMessage(err))
    } finally {
      setConnecting(false)
    }
  }

  function toggleCourseSelected(courseId) {
    setSelectedCourseIds(prev => prev.includes(courseId) ? prev.filter(id => id !== courseId) : [...prev, courseId])
  }

  // essay_calculator("서술형 평가-문항")는 structured와 같은 양식(문항별 답변)을 쓰고,
  // 지문도 structured와 마찬가지로 선택 사항이다(참고 자료가 필요 없는 문항도 있음) —
  // "구조화된 보고서 + 계산기"에 더 가깝다. essay(자유서술 한 칸)만 지문이 필수다.
  const usesTemplate = responseType === 'structured' || responseType === 'essay_calculator'

  // 새 배정에서 유형을 바꾸면 그 유형에 맞는 종류의 양식을 기본 선택해준다 — 서술형 평가-문항은
  // 문항 세트, 구조화된 보고서는 보고서 양식(해당 종류가 하나도 없으면 선택은 그대로 둔다).
  function handleResponseTypeChange(value) {
    setResponseType(value)
    const preferredKind = value === 'essay_calculator' ? TEMPLATE_KIND_QUESTION_SET : 'report'
    const current = templates.find(t => t.id === templateId)
    if (current && getTemplateKind(current) === preferredKind) return
    const preferred = templates.find(t => getTemplateKind(t) === preferredKind)
    if (preferred) setTemplateId(preferred.id)
  }

  async function handleSave() {
    if (responseType === 'essay' && !passageId) { alert('지문을 선택해주세요.'); return }
    if (usesTemplate && !templateId) { alert('양식 또는 문항 세트를 선택해주세요.'); return }
    if (!title.trim()) { alert('배정 제목을 입력해주세요.'); return }
    const parsedTimeLimit = timeLimitMinutes === '' ? null : Number(timeLimitMinutes)
    if (parsedTimeLimit != null && (!Number.isFinite(parsedTimeLimit) || parsedTimeLimit <= 0)) {
      alert('제한시간은 1분 이상으로 입력하거나 비워두세요.')
      return
    }
    if (!isEdit && classroomEnabled) {
      if (selectedCourseIds.length === 0) { alert('게시할 Classroom 수업을 하나 이상 선택해주세요.'); return }
      if (publishMode === 'scheduled' && !scheduledAtStr) { alert('예약 게시 시각을 입력해주세요.'); return }
    }
    let scheduledAt = null
    if (!isEdit && classroomEnabled && publishMode === 'scheduled') {
      scheduledAt = new Date(scheduledAtStr)
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
        alert('예약 시각은 지금보다 이후여야 합니다.')
        return
      }
    }

    const experiment = experimentEnabled
      ? { tool: 'motion-tracker', mode: experimentMode, required: experimentRequired }
      : null
    const effectiveFocusGuard = experimentEnabled ? false : focusGuardEnabled
    let dataCollection = null
    if (dataEnabled) {
      const design = normalizeDesign(dataDesign)
      const designErrors = validateDesign(design)
      if (designErrors.length) { alert(`공동 데이터 수집 설계를 확인해 주세요.\n\n· ${designErrors.join('\n· ')}`); return }
      dataCollection = { design }
    }

    setSaving(true)
    setClassroomError('')
    try {
      const dueAt = dueAtStr ? new Date(`${dueAtStr}T23:59:59`) : null
      if (isEdit) {
        await updateAssignment(assignmentId, {
          title: title.trim(),
          dueAt,
          wordLimit: wordLimit ? Number(wordLimit) : null,
          status,
          calculatorEnabled: responseType === 'essay_calculator' ? calculatorEnabled : false,
          waitingRoomEnabled,
          timeLimitMinutes: parsedTimeLimit,
          focusGuardEnabled: effectiveFocusGuard,
          experiment,
          dataCollection
        })
        navigate(`/admin/assignments/${assignmentId}`)
        return
      }

      const id = await createAssignment({
        responseType,
        passageId: responseType === 'essay' ? passageId : (passageId || null),
        templateId: usesTemplate ? templateId : null,
        calculatorEnabled: responseType === 'essay_calculator' ? calculatorEnabled : false,
        waitingRoomEnabled,
        timeLimitMinutes: parsedTimeLimit,
        focusGuardEnabled: effectiveFocusGuard,
        experiment,
        dataCollection,
        title: title.trim(),
        dueAt,
        wordLimit: wordLimit ? Number(wordLimit) : null
      })

      if (classroomEnabled && selectedCourseIds.length > 0) {
        setPublishing(true)
        try {
          const linkUrl = `${window.location.origin}/write/${id}`
          // 여러 수업에 순서대로 게시한다 — 하나가 실패해도(예: 일시적 API 오류) 나머지는
          // 계속 시도하고, 성공한 것만 모아서 classrooms 배열로 저장한다.
          const classrooms = []
          const failed = []
          for (const courseId of selectedCourseIds) {
            const course = courses.find(c => c.id === courseId)
            try {
              const result = await createCourseWork(courseId, {
                title: title.trim(),
                description: experiment
                  ? `실험 분석 + 보고서 과제입니다. 아래 링크에서 [실험 시작]으로 영상을 분석한 뒤 보고서를 작성해주세요.\n${linkUrl}`
                  : `서술형 수행평가입니다. 아래 링크에서 지문을 읽고 답안을 작성해주세요.\n${linkUrl}`,
                linkUrl,
                dueDate: dueAt || undefined,
                scheduledAt: scheduledAt || undefined
              })
              classrooms.push({
                courseId,
                courseWorkId: result.id,
                courseName: course?.name || '',
                alternateLink: result.alternateLink || '',
                scheduledAt: scheduledAt || null,
                postedAt: new Date()
              })
            } catch (err) {
              console.error(`Classroom 게시 실패(${course?.name || courseId}):`, err)
              failed.push(course?.name || courseId)
            }
          }
          if (classrooms.length > 0) await updateAssignment(id, { classrooms })
          if (failed.length > 0) {
            alert(`배정은 저장되었지만 다음 수업에는 게시하지 못했습니다: ${failed.join(', ')}\n대시보드에서 다시 시도할 수 있습니다.`)
          }
        } catch (err) {
          // 배정 자체는 이미 만들어졌으니 되돌리지 않는다 — Classroom 게시만 실패했다고
          // 알리고, 교사는 대시보드에서 다시 게시를 시도할 수 있다(AssignmentDashboard.jsx).
          console.error('Classroom 게시 실패:', err)
          alert(`배정은 저장되었지만 Classroom 게시에는 실패했습니다: ${getClassroomErrorMessage(err, '게시')}\n대시보드에서 다시 시도할 수 있습니다.`)
        } finally {
          setPublishing(false)
        }
      }

      navigate(`/admin/assignments/${id}`)
    } catch (err) {
      console.error('배정 저장 실패:', err)
      alert('저장 중 오류가 발생했습니다.')
    } finally {
      setSaving(false)
    }
  }

  const inputClass = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'
  const labelClass = 'block text-xs font-bold text-gray-600 mb-1.5'

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-canvas"><div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>
  }

  if (accessDenied) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="text-center">
          <p className="text-gray-500 mb-4">{isCopy ? '다른 교사가 만든 배정이라 복제할 수 없습니다.' : '다른 교사가 만든 배정이라 수정할 수 없습니다.'}</p>
          <button onClick={() => navigate('/admin')} className="text-indigo-600 text-sm underline">돌아가기</button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <AppHeader title={isEdit ? '배정 수정' : isCopy ? '배정 복제' : '새 배정 만들기'} onBack={() => navigate('/admin')} />

      <main className="flex-1 p-5 max-w-xl mx-auto w-full space-y-5">
        <div>
          <label className={labelClass}>응답 유형</label>
          <div className="flex gap-2">
            {[
              { value: 'essay', label: '서술형 (지문 + 자유서술)' },
              { value: 'essay_calculator', label: '서술형 평가-문항 (양식별 답변 + 채점)' },
              { value: 'structured', label: '구조화된 보고서 (양식에 맞춰 항목별 작성)' }
            ].map(opt => (
              <button
                key={opt.value}
                type="button"
                onClick={() => !isEdit && handleResponseTypeChange(opt.value)}
                disabled={isEdit}
                className={`flex-1 rounded-xl border px-3 py-2.5 text-xs font-medium text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  responseType === opt.value ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {isEdit && <p className="mt-1.5 text-xs text-gray-400">학생 작성 기록의 일관성을 위해 배정 후에는 응답 유형을 바꿀 수 없습니다.</p>}
        </div>

        {responseType === 'essay_calculator' && (
          <div className="-mt-2 space-y-2">
            <p className="text-xs text-gray-400">구조화된 보고서와 같은 문항별 답변 양식이며(지문은 선택), 채점 기능이 제공됩니다.</p>
            <div className="rounded-xl border border-gray-200 bg-white p-3.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={calculatorEnabled}
                  onChange={e => setCalculatorEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
                />
                <span className="text-sm font-bold text-gray-800">🧮 공학용 계산기 제공</span>
              </label>
              <p className="mt-1.5 text-xs text-gray-400">켜면 학생 작성 화면 오른쪽에 공학용 계산기가 항상 표시됩니다(모바일/좁은 화면에서는 버튼으로 열고 닫습니다). 계산이 필요 없는 과목이면 꺼두세요.</p>
            </div>
          </div>
        )}

        {/* 대기실은 응답 유형과 무관하게 쓸 수 있다 — 계산기가 없는 배정이면 학생은 연습용
            입력창만 보게 된다. */}
        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={waitingRoomEnabled}
              onChange={e => setWaitingRoomEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
            />
            <span className="text-sm font-bold text-gray-800">⏳ 평가 시작 전 준비 시간(대기실) 사용</span>
          </label>
          <p className="mt-1.5 text-xs text-gray-400">켜면 학생은 접속해도 문항이 보이지 않고, 연습용 입력창{responseType === 'essay_calculator' && calculatorEnabled ? '과 공학용 계산기' : ''}만 써볼 수 있습니다. 대시보드에서 "평가 시작"을 누르는 순간 모든 학생 화면에 문항이 나타납니다.</p>
        </div>

        {usesTemplate && (
          <div>
            <label className={labelClass}>{responseType === 'essay_calculator' ? '문항 세트 / 보고서 양식' : '보고서 양식'}</label>
            {templates.length === 0 ? (
              <p className="text-sm text-gray-400">활성화된 양식이 없습니다. 먼저 "서술형 문항 관리" 또는 "보고서 양식 관리"에서 만들어주세요.</p>
            ) : (
              <select className={inputClass} value={templateId} onChange={e => setTemplateId(e.target.value)} disabled={isEdit}>
                {/* 서술형 평가-문항이면 문항 세트를 먼저 보여준다 — 두 종류 모두 같은 섹션 구조라
                    어느 쪽을 골라도 동작은 같다. */}
                {(responseType === 'essay_calculator' ? ['question_set', 'report'] : ['report', 'question_set']).map(kind => {
                  const group = templates.filter(t => getTemplateKind(t) === kind)
                  if (group.length === 0) return null
                  const isQuestionSet = kind === TEMPLATE_KIND_QUESTION_SET
                  return (
                    <optgroup key={kind} label={isQuestionSet ? '서술형 문항 세트' : '보고서 양식'}>
                      {group.map(t => (
                        <option key={t.id} value={t.id}>{t.title} ({t.sections?.length || 0}개 {isQuestionSet ? '문항' : '섹션'})</option>
                      ))}
                    </optgroup>
                  )
                })}
              </select>
            )}
          </div>
        )}

        <div>
          <label className={labelClass}>
            지문 선택{responseType !== 'essay' && ' (선택, 참고 자료로만 보여줍니다)'}
          </label>
          {passages.length === 0 ? (
            <p className="text-sm text-gray-400">활성화된 지문이 없습니다.{responseType === 'essay' && ' 먼저 지문을 등록해주세요.'}</p>
          ) : (
            <select className={inputClass} value={passageId} onChange={e => setPassageId(e.target.value)} disabled={isEdit}>
              {responseType !== 'essay' && <option value="">지문 없음</option>}
              {passages.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          )}
          {isEdit && <p className="mt-1.5 text-xs text-gray-400">학생 작성 기록의 일관성을 위해 배정된 지문은 변경할 수 없습니다.</p>}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={experimentEnabled}
              onChange={e => setExperimentEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
            />
            <span className="text-sm font-bold text-gray-800">🎥 실험 연결 (Motion Tracker 영상 분석)</span>
          </label>
          <p className="mt-1.5 text-xs text-gray-400">켜면 학생 작성 화면 위에 [실험 시작] 카드가 생깁니다. 학생이 Motion Tracker에서 분석을 마치고 "과제에 결과 제출"을 누르면 보고서 이미지·측정 데이터·회귀값이 이 배정에 자동으로 붙고, 대시보드에서 실험 완료 여부를 볼 수 있습니다.</p>
          {experimentEnabled && (
            <div className="mt-3 space-y-2">
              <select className={inputClass} value={experimentMode} onChange={e => setExperimentMode(e.target.value)}>
                {Object.entries(EXPERIMENT_MODES).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={experimentRequired}
                  onChange={e => setExperimentRequired(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
                />
                실험 결과를 제출해야 보고서를 제출할 수 있음
              </label>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-3.5">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={dataEnabled}
              onChange={e => setDataEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
            />
            <span className="text-sm font-bold text-gray-800">📊 공동 데이터 수집 (모둠별 측정 → 학급 데이터)</span>
          </label>
          <p className="mt-1.5 text-xs text-gray-400">
            켜면 모둠마다 맡은 조건의 측정값을 입력하고, 반 전체가 하나의 데이터표를 함께 씁니다. 모둠 편성·진행 현황·내려받기(CSV/XLSX)는
            배정 대시보드의 '📊 공동 데이터'에서 합니다. 보고서 양식에 '📊 공동 데이터' 섹션을 넣으면 학급 데이터표가 보고서에 들어갑니다.
          </p>
          {dataEnabled && (
            <div className="mt-3">
              <DesignEditor design={dataDesign} onChange={setDataDesign} locked={isEdit} />
            </div>
          )}
        </div>

        <div>
          <label className={labelClass}>배정 제목</label>
          <input className={inputClass} value={title} onChange={e => setTitle(e.target.value)} placeholder="예: 2학기 서술형 수행평가 — 밀리컨 실험" />
        </div>

        <div>
          <label className={labelClass}>마감일 (선택)</label>
          <input type="date" className={inputClass} value={dueAtStr} onChange={e => setDueAtStr(e.target.value)} />
        </div>

        <div>
          <label className={labelClass}>제한시간 (선택)</label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min="1"
              className={`${inputClass} max-w-[120px]`}
              value={timeLimitMinutes}
              onChange={e => setTimeLimitMinutes(e.target.value)}
              placeholder="없음"
            />
            <span className="text-sm text-gray-500">분</span>
            {[30, 45, 50, 60].map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setTimeLimitMinutes(String(m))}
                className={`rounded-lg border px-2.5 py-1 text-xs ${Number(timeLimitMinutes) === m ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}
              >
                {m}분
              </button>
            ))}
            {timeLimitMinutes !== '' && (
              <button type="button" onClick={() => setTimeLimitMinutes('')} className="text-xs text-gray-400 hover:text-gray-600 underline">
                없음
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-400">
            {waitingRoomEnabled
              ? '대시보드에서 "평가 시작"을 누른 순간부터 모든 학생이 같은 시간을 잽니다.'
              : '학생마다 처음 들어온 순간부터 잽니다. 모두 같은 시각에 시작하려면 위의 "평가 시작 전 준비 시간(대기실)"을 켜세요.'}
            {' '}학생 화면에 남은 시간이 표시되고, 시간이 끝나면 그때까지 쓴 내용으로 자동 제출됩니다. 진행 중에 바꾸면 학생 화면에 바로 반영됩니다.
          </p>
          {/* 화면 이탈 감지는 제한시간이 있는 평가에서만 작동한다(utils/focusGuard.js). */}
          {timeLimitMinutes !== '' && experimentEnabled && (
            <p className="mt-2 text-xs text-amber-600">실험 연결 과제에서는 화면 이탈 감지를 쓰지 않습니다 — 학생이 분석 앱에 다녀오는 시간이 모두 이탈로 잡히기 때문입니다.</p>
          )}
          {timeLimitMinutes !== '' && !experimentEnabled && (
            <div className="mt-3 rounded-xl border border-gray-200 bg-white p-3.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={focusGuardEnabled}
                  onChange={e => setFocusGuardEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
                />
                <span className="text-sm font-bold text-gray-800">🚨 화면 이탈 감지 (평가 중 전체화면 사용)</span>
              </label>
              <p className="mt-1.5 text-xs text-gray-400">
                학생이 평가를 시작할 때 전체화면으로 전환하고, 다른 탭·앱으로 이동하면 횟수와 시간을 기록해 대시보드에 바로 알립니다. 학생 화면에는 경고창이 뜹니다.
                다른 탭을 원천 차단하려면 시험 전에 태블릿의 "화면 고정"(안드로이드) / "사용법 유도"(아이패드)를 켜도록 안내하세요 — 자세한 방법은 사용법 페이지 참고.
              </p>
            </div>
          )}
        </div>

        {responseType === 'essay' && (
          <div>
            <label className={labelClass}>목표 분량 override (선택, 비우면 지문 기본값 사용)</label>
            <input type="number" className={`${inputClass} max-w-[140px]`} value={wordLimit} onChange={e => setWordLimit(e.target.value)} placeholder="800" />
          </div>
        )}

        {isEdit && (
          <div>
            <label className={labelClass}>배정 상태</label>
            <select className={`${inputClass} max-w-[180px]`} value={status} onChange={e => setStatus(e.target.value)}>
              <option value="open">진행 중</option>
              <option value="closed">마감</option>
            </select>
          </div>
        )}

        {/* Classroom 연동은 새로 만들 때만 이 화면에서 설정한다. 기존 배정에 나중에 연결하는
            것은 대시보드(AssignmentDashboard.jsx)에서 하며, 거기서도 예약 게시를 걸 수 있다. */}
        {!isEdit && (
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={classroomEnabled}
                onChange={e => setClassroomEnabled(e.target.checked)}
                disabled={!hasClassroomConfig()}
                className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
              />
              <span className="text-sm font-bold text-gray-800">🎓 Google Classroom에도 게시</span>
            </label>

            {!hasClassroomConfig() ? (
              <p className="mt-1.5 text-xs text-gray-400">VITE_GOOGLE_CLIENT_ID 환경변수가 설정되지 않아 Classroom 게시를 사용할 수 없습니다. 링크를 직접 공유해주세요.</p>
            ) : classroomEnabled && (
              <div className="mt-3 space-y-3">
                {!courses ? (
                  <button
                    type="button"
                    onClick={handleConnectClassroom}
                    disabled={connecting}
                    className="w-full py-2.5 rounded-xl border border-gray-200 text-sm font-medium hover:bg-gray-50 disabled:opacity-40"
                  >
                    {connecting ? '연결 중...' : 'Classroom 연결하기'}
                  </button>
                ) : courses.length === 0 ? (
                  <p className="text-xs text-gray-400">담당 중인 활성 수업이 없습니다.</p>
                ) : (
                  <>
                    <div>
                      <label className={labelClass}>게시할 수업 (여러 개 선택 가능 — 같은 과제를 여러 반에 동시 배정)</label>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto rounded-xl border border-gray-200 p-2">
                        {courses.map(c => (
                          <label key={c.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedCourseIds.includes(c.id)}
                              onChange={() => toggleCourseSelected(c.id)}
                              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
                            />
                            {c.name}
                          </label>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>게시 시점</label>
                      <div className="flex gap-2">
                        {[['now', '지금 게시'], ['scheduled', '예약 게시']].map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setPublishMode(value)}
                            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                              publishMode === value ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {publishMode === 'scheduled' && (
                      <div>
                        <label className={labelClass}>예약 게시 시각</label>
                        <input
                          type="datetime-local"
                          className={inputClass}
                          value={scheduledAtStr}
                          min={nowForDatetimeLocal()}
                          onChange={e => setScheduledAtStr(e.target.value)}
                        />
                        <p className="mt-1 text-xs text-gray-400">지정한 시각까지 Classroom에 초안으로만 남아있다가, 그 시각에 자동으로 학생들에게 공개됩니다.</p>
                      </div>
                    )}
                  </>
                )}
                {classroomError && <p className="text-xs text-red-500">{classroomError}</p>}
              </div>
            )}
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={saving || publishing || (responseType === 'essay' && passages.length === 0) || (usesTemplate && templates.length === 0)}
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold disabled:opacity-40 transition-colors"
        >
          {publishing ? 'Classroom에 게시 중...' : saving ? '저장 중...' : isEdit ? '변경 사항 저장' : '배정 저장'}
        </button>
      </main>
    </div>
  )
}

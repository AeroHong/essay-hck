import React, { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import { listPassages, getAssignment, createAssignment, updateAssignment } from '../../services/essay.js'
import { listTemplates, getTemplateKind, TEMPLATE_KIND_QUESTION_SET, createTemplate, updateTemplate } from '../../services/reportTemplates.js'
import { hasClassroomConfig, signInToClassroom, listMyCourses, createCourseWork, getClassroomErrorMessage } from '../../services/classroom.js'
import { nowForDatetimeLocal } from '../../utils/datetimeLocal.js'
import { EXPERIMENT_MODES, experimentTool } from '../../services/experiments.js'
import AppHeader from '../../components/brand/AppHeader.jsx'
import { normalizeDesign, toEditorDesign } from '../../components/data/DesignEditor.jsx'
import DesignSheet from '../../components/data/DesignSheet.jsx'
import { DESIGN_PRESETS, validateDesign, planRowCount, designOverviewText } from '../../utils/dataCollection.js'
import ReportTemplateForm, { toEditorForm, formToTemplate, addAutoSectionGroup } from '../../components/templates/ReportTemplateForm.jsx'
import { REPORT_TEMPLATE_PRESETS } from '../../utils/templatePresets.js'
import { isAutoSection } from '../../utils/sectionTypes.js'
import { finishRubrics, isGradingEnabled } from '../../utils/grading.js'
import { getTemplateRubrics, saveTemplateRubrics } from '../../services/rubrics.js'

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
  // 채점 — 서술형 평가는 기본으로 켜고, 보고서는 골라서 켠다(utils/grading.js). 지문 논술은 섹션이 없어 쓰지 않는다.
  const [gradingEnabled, setGradingEnabled] = useState(false)
  const [dataDesign, setDataDesign] = useState(() => toEditorDesign(DESIGN_PRESETS.pendulum.design))
  const [status, setStatus] = useState('open')
  // 화면 상태 — 새 배정은 과제 종류를 고르기 전까지 다음 단계를 숨긴다(수정·복제는 이미 정해져 있음).
  const [kindPicked, setKindPicked] = useState(isEdit || isCopy)
  const [kindOpen, setKindOpen] = useState(false)
  const [showAllTemplates, setShowAllTemplates] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [designOpen, setDesignOpen] = useState(false)
  // '이 배정용으로 고치기' 시트 — { form, editingId } 또는 null. 기본 양식은 그대로 두고 복사본을 새 양식으로
  // 저장해 이 배정에 연결한다. 이번 화면에서 만든 복사본(draftTemplateIds)을 다시 고치면 새로 만들지 않고 그걸 고친다.
  const [templateSheet, setTemplateSheet] = useState(null)
  const [draftTemplateIds, setDraftTemplateIds] = useState([])
  const [templateSaving, setTemplateSaving] = useState(false)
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
          setGradingEnabled(isGradingEnabled(assignment))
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

  // 과제 종류 고르기(새 배정·복제에서만) — 실험 데이터는 보고서 전용이라 다른 종류로 바꾸면 끈다.
  // 지문은 지문 논술에서만 첫 지문을 미리 고르고, 다른 종류에서는 '없음'으로 시작한다.
  function handleKindPick(k) {
    handleResponseTypeChange(k.type)
    if (k.type !== 'structured') {
      setExperimentEnabled(false)
      setDataEnabled(false)
    }
    if (!kindPicked || KIND_BY_TYPE[responseType] !== k.id) setGradingEnabled(k.type === 'essay_calculator')
    if (k.type === 'essay' && !passageId && passages.length) setPassageId(passages[0].id)
    if (k.type !== 'essay' && !kindPicked) setPassageId('')
    setKindPicked(true)
    setKindOpen(false)
  }

  /**
   * 양식 시트 열기. base가 없으면 지금 고른 양식, 그것도 없으면 '공동 데이터 탐구 보고서' 예시에서 시작한다.
   * @param {{addDataset?: boolean, preset?: string}} opts
   */
  function openTemplateSheet({ addDataset = false, preset = null } = {}) {
    const current = templates.find(t => t.id === templateId)
    const usePreset = Boolean(preset) || !current || getTemplateKind(current) !== 'report'
    const base = usePreset ? REPORT_TEMPLATE_PRESETS[preset || 'dataInquiry'].template : current
    const editingId = !usePreset && draftTemplateIds.includes(current.id) ? current.id : null
    let form = toEditorForm(base)
    if (!editingId) form.title = `${base.title} — ${title.trim() || '이 배정용'}`
    if (addDataset) form = addAutoSectionGroup(form, 'dataset', 'Ⅱ. 실험 결과')
    setTemplateSheet({ form, editingId, fromPreset: usePreset, rubrics: usePreset ? {} : null })
    // 고르던 양식의 모범답안·채점 기준도 가져온다(복사본이면 함께 복사된다). 남이 만든 양식이면 읽을 수 없어 빈 채로 시작한다
    if (!usePreset) {
      getTemplateRubrics(current.id)
        .then(rubrics => setTemplateSheet(prev => prev && { ...prev, rubrics }))
        .catch(err => {
          console.error('채점 기준 조회 실패:', err)
          // 이 배정용 양식을 고치는 중이면 못 불러온 기준을 빈 것으로 덮어쓰지 않게 칸을 숨긴다
          setTemplateSheet(prev => prev && { ...prev, rubrics: editingId ? null : {} })
        })
    }
  }

  function fillOverviewFromDesign() {
    if (!templateSheet) return
    const overview = designOverviewText(normalizeDesign(dataDesign))
    const cur = templateSheet.form.description.trim()
    if (cur && cur !== overview && !window.confirm('양식 설명을 설계 내용으로 바꿀까요? 지금 적힌 설명은 사라집니다.')) return
    setTemplateSheet(prev => ({ ...prev, form: { ...prev.form, description: overview } }))
  }

  async function saveTemplateSheet() {
    const { payload, error } = formToTemplate(templateSheet.form)
    if (error) { alert(error); return }
    setTemplateSaving(true)
    try {
      let id = templateSheet.editingId
      if (id) {
        await updateTemplate(id, payload)
        setTemplates(prev => prev.map(t => (t.id === id ? { ...t, ...payload } : t)))
      } else {
        id = await createTemplate(payload)
        setTemplates(prev => [{ id, ...payload, kind: 'report', active: true, createdBy: user.uid }, ...prev])
        setDraftTemplateIds(prev => [...prev, id])
        setTemplateId(id)
        // 기준 저장이 실패해 다시 눌러도 양식이 또 생기지 않게, 지금부터는 이 양식을 고치는 것으로 둔다
        setTemplateSheet(prev => ({ ...prev, editingId: id }))
      }
      if (templateSheet.rubrics) {
        try {
          await saveTemplateRubrics(id, finishRubrics(templateSheet.rubrics, payload.sections))
        } catch (err) {
          console.error('채점 기준 저장 실패:', err)
          alert('양식은 저장했지만 모범답안·채점 기준을 저장하지 못했습니다. 저장을 다시 눌러 주세요.')
          return
        }
      }
      setTemplateSheet(null)
    } catch (err) {
      console.error('양식 저장 실패:', err)
      alert('양식을 저장하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      setTemplateSaving(false)
    }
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
      ? { tool: experimentTool({ mode: experimentMode }), mode: experimentMode, required: experimentRequired }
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
          dataCollection,
          gradingEnabled: usesTemplate ? gradingEnabled : false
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
        gradingEnabled: usesTemplate ? gradingEnabled : false,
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


  const inputClass = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:bg-gray-50 disabled:text-gray-500'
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

  // ── 단계 구성 — 과제 종류에 따라 보이는 단계가 다르다 ──
  const kind = KIND_BY_TYPE[responseType] || 'exam'
  const kindInfo = TASK_KINDS.find(k => k.id === kind)
  const template = usesTemplate ? (templates.find(t => t.id === templateId) || null) : null
  const preferredTemplateKind = kind === 'exam' ? TEMPLATE_KIND_QUESTION_SET : 'report'
  const listedTemplates = showAllTemplates || isEdit
    ? templates
    : templates.filter(t => getTemplateKind(t) === preferredTemplateKind || t.id === templateId)
  const hiddenTemplateCount = templates.length - listedTemplates.length
  // 실험 데이터는 보고서에서만 — 다른 종류의 예전 배정에 이미 켜져 있으면 끌 수 있게 보여 준다.
  const showExperimentStep = kind === 'report' || experimentEnabled || dataEnabled
  const showProgress = kindPicked
  const sectionsOfTemplate = template?.sections || []
  const templateHasDataset = sectionsOfTemplate.some(s => s.type === 'dataset')
  const templateHasExperiment = sectionsOfTemplate.some(s => s.type === 'experiment')
  const scoreTotal = sectionsOfTemplate.reduce((sum, s) => sum + (Number(s.maxScore) || 0), 0)
  const unscoredCount = sectionsOfTemplate.filter(s => !isAutoSection(s) && !(Number(s.maxScore) > 0)).length
  const designStats = (() => {
    if (!dataEnabled) return null
    const d = normalizeDesign(dataDesign)
    const errs = validateDesign(d)
    if (errs.length) return { errors: errs }
    const split = d.factors.filter(f => f.split)
    const all = d.factors.filter(f => !f.split)
    return {
      d,
      rows: planRowCount(d),
      split: split.map(f => f.label).join(' × ') || '없음',
      all: all.length ? `${all.map(f => `${f.label} ${f.levels.length}`).join(' × ')} × ${d.trials}회` : `${d.trials}회`
    }
  })()
  const hasTimeLimit = timeLimitMinutes !== ''

  // ── 설정 확인(요약 패널) ── level: ok | warn | info
  const checks = []
  if (kindPicked) {
    if (!title.trim()) checks.push({ level: 'warn', text: '배정 제목을 입력해 주세요.' })
    if (usesTemplate && !template) checks.push({ level: 'warn', text: kind === 'exam' ? '문항 세트를 골라 주세요.' : '보고서 양식을 골라 주세요.' })
    if (responseType === 'essay' && !passageId) checks.push({ level: 'warn', text: '지문을 골라 주세요.' })
    if (dataEnabled && template && !templateHasDataset) {
      const msg = '공동 데이터를 켰지만 양식에 "📊 공동 데이터" 섹션이 없어요. 학생 보고서에 학급 데이터표가 들어가지 않아요.'
      checks.push(!isEdit && getTemplateKind(template) === 'report'
        ? { level: 'warn', text: msg, action: { label: '섹션 넣어서 고치기', onClick: () => openTemplateSheet({ addDataset: true }) } }
        : { level: 'warn', text: msg, link: `/admin/templates/${template.id}/edit`, linkText: '양식 편집' })
    }
    if (!dataEnabled && templateHasDataset) checks.push({ level: 'warn', text: '양식에 공동 데이터 섹션이 있는데 공동 데이터 수집이 꺼져 있어요.' })
    if (!experimentEnabled && templateHasExperiment) checks.push({ level: 'warn', text: '양식에 실험 결과 섹션이 있는데 실험 도구 연결이 꺼져 있어요.' })
    if (dataEnabled && templateHasDataset) checks.push({ level: 'ok', text: '양식에 공동 데이터 섹션이 있어요.' })
    if (experimentEnabled && templateHasExperiment) checks.push({ level: 'ok', text: '양식에 실험 결과 섹션이 있어요.' })
    if (designStats?.errors) checks.push({ level: 'warn', text: `공동 데이터 설계에 고칠 곳이 ${designStats.errors.length}개 있어요.` })
    if (usesTemplate && gradingEnabled && template && unscoredCount > 0) {
      const what = kind === 'exam' ? '문항' : '섹션'
      checks.push(!isEdit && kind === 'report' && getTemplateKind(template) === 'report'
        ? { level: 'warn', text: `채점을 켰는데 배점이 없는 ${what}이 ${unscoredCount}개 있어요.`, action: { label: '배점 넣어서 고치기', onClick: () => openTemplateSheet() } }
        : { level: 'warn', text: `채점을 켰는데 배점이 없는 ${what}이 ${unscoredCount}개 있어요.` })
    }
    if (usesTemplate && gradingEnabled && template && unscoredCount === 0 && scoreTotal > 0) checks.push({ level: 'ok', text: `배점 합계 ${scoreTotal}점 — 채점 켜짐` })
    if (hasTimeLimit && experimentEnabled) checks.push({ level: 'info', text: '실험 도구를 연결한 과제라 화면 이탈 감지는 쓰지 않아요(실험 도구에 다녀오는 시간이 이탈로 잡혀서).' })
    if (hasTimeLimit && !experimentEnabled && focusGuardEnabled) checks.push({ level: 'ok', text: '제한시간이 있어 화면 이탈 감지가 작동해요.' })
    if (dataEnabled && !isEdit) checks.push({ level: 'info', text: '배정을 만든 뒤 대시보드의 "📊 공동 데이터"에서 반을 추가하고 모둠을 편성하세요.' })
    if (!isEdit && classroomEnabled && courses && selectedCourseIds.length === 0) checks.push({ level: 'warn', text: '게시할 Classroom 수업을 골라 주세요.' })
  }

  const canSave = kindPicked && !saving && !publishing &&
    !(responseType === 'essay' && passages.length === 0) && !(usesTemplate && templates.length === 0)
  const saveLabel = publishing ? 'Classroom에 게시 중…' : saving ? '저장 중…' : isEdit ? '변경 사항 저장' : '배정 만들기'

  let stepNo = 1
  const nextStep = () => { stepNo += 1; return stepNo }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <AppHeader title={isEdit ? '배정 수정' : isCopy ? '배정 복제' : '새 배정 만들기'} onBack={() => navigate('/admin')} />

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-start gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">

          {/* ① 과제 종류 */}
          {kindPicked && !kindOpen ? (
            <StepCard n={1} compact>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-bold text-gray-900">과제 종류</p>
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-sm font-bold text-indigo-700">{kindInfo.label}</span>
                <span className="text-xs text-gray-500">{kindInfo.desc}</span>
                {isEdit
                  ? <span className="ml-auto text-xs text-gray-400" title="학생 작성 기록의 일관성을 위해 만든 뒤에는 바꿀 수 없습니다">🔒 바꿀 수 없음</span>
                  : <button type="button" onClick={() => setKindOpen(true)} className="ml-auto text-sm font-medium text-indigo-600 hover:text-indigo-800">바꾸기</button>}
              </div>
            </StepCard>
          ) : (
            <StepCard n={1} title="과제 종류" sub="어떤 수업 활동인지 고르면, 거기에 맞는 설정만 보여요. 만든 뒤에는 바꿀 수 없어요.">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {TASK_KINDS.map(k => {
                  const active = kindPicked && kind === k.id
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => handleKindPick(k)}
                      className={`rounded-2xl border p-4 text-left transition-colors ${active ? 'border-2 border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40'}`}
                    >
                      <span className="text-xl" aria-hidden="true">{k.icon}</span>
                      <p className={`mt-1.5 text-[15px] font-bold ${active ? 'text-indigo-800' : 'text-gray-900'}`}>{k.label}</p>
                      <p className={`mt-1 text-xs leading-relaxed ${active ? 'text-indigo-700' : 'text-gray-500'}`}>{k.desc}</p>
                    </button>
                  )
                })}
              </div>
            </StepCard>
          )}

          {showProgress && (
            <>
              {/* ② 내용 */}
              <StepCard
                n={nextStep()}
                title="내용"
                sub={kind === 'exam' ? '서술형 평가에는 문항 세트가 먼저 나와요.' : kind === 'report' ? '탐구·실험 보고서에는 보고서 양식이 먼저 나와요.' : '학생이 읽고 쓸 지문을 고르세요.'}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {usesTemplate && (
                    <div className="sm:col-span-2">
                      <label className={labelClass}>{kind === 'exam' ? '문항 세트' : '보고서 양식'}{isEdit && ' 🔒'}</label>
                      {templates.length === 0 ? (
                        <>
                          <p className="text-sm text-gray-500">
                            활성화된 양식이 없습니다. {kind === 'report'
                              ? '예시에서 바로 만들 수 있어요.'
                              : <>먼저 <a href="/admin/question-sets/new" className="text-indigo-600 underline">문항 세트를 만들어 주세요</a>.</>}
                          </p>
                          {kind === 'report' && !isEdit && (
                            <button type="button" onClick={() => openTemplateSheet({ preset: 'dataInquiry' })} className="mt-1.5 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
                              예시(공동 데이터 탐구 보고서)에서 만들기
                            </button>
                          )}
                        </>
                      ) : (
                        <select className={inputClass} value={templateId} onChange={e => setTemplateId(e.target.value)} disabled={isEdit}>
                          {!template && <option value="">— 골라 주세요 —</option>}
                          {[preferredTemplateKind, preferredTemplateKind === 'report' ? TEMPLATE_KIND_QUESTION_SET : 'report'].map(tk => {
                            const group = listedTemplates.filter(t => getTemplateKind(t) === tk)
                            if (!group.length) return null
                            const isQs = tk === TEMPLATE_KIND_QUESTION_SET
                            return (
                              <optgroup key={tk} label={isQs ? '서술형 문항 세트' : '보고서 양식'}>
                                {group.map(t => <option key={t.id} value={t.id}>{t.title} ({t.sections?.length || 0}개 {isQs ? '문항' : '섹션'})</option>)}
                              </optgroup>
                            )
                          })}
                        </select>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        {!isEdit && kind === 'report' && template && getTemplateKind(template) === 'report' && (
                          <button type="button" onClick={() => openTemplateSheet()} className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
                            ✎ {draftTemplateIds.includes(template.id) ? '이 배정용 양식 고치기' : '이 배정용으로 고치기'}
                          </button>
                        )}
                        {!isEdit && kind === 'report' && (
                          <button type="button" onClick={() => openTemplateSheet({ preset: 'dataInquiry' })} className="text-xs text-indigo-600 underline hover:text-indigo-800">
                            예시(공동 데이터 탐구 보고서)에서 새로 만들기
                          </button>
                        )}
                        {!isEdit && hiddenTemplateCount > 0 && (
                          <button type="button" onClick={() => setShowAllTemplates(true)} className="text-xs text-gray-500 underline hover:text-indigo-700">
                            {kind === 'exam' ? '보고서 양식' : '문항 세트'}도 보기 ({hiddenTemplateCount})
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className={usesTemplate ? '' : 'sm:col-span-2'}>
                    <label className={labelClass}>{responseType === 'essay' ? '지문' : '참고 지문 (선택)'}{isEdit && ' 🔒'}</label>
                    {passages.length === 0 ? (
                      <p className="text-sm text-gray-500">활성화된 지문이 없습니다.{responseType === 'essay' && <> 먼저 <a href="/admin/passages/new" className="text-indigo-600 underline">지문을 등록</a>해 주세요.</>}</p>
                    ) : (
                      <select className={inputClass} value={passageId} onChange={e => setPassageId(e.target.value)} disabled={isEdit}>
                        {responseType !== 'essay' && <option value="">없음</option>}
                        {passages.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                      </select>
                    )}
                  </div>
                  {responseType === 'essay' && (
                    <div>
                      <label className={labelClass}>목표 분량 (선택)</label>
                      <input type="number" className={inputClass} value={wordLimit} onChange={e => setWordLimit(e.target.value)} placeholder="지문 기본값" />
                    </div>
                  )}
                </div>

                {template && sectionsOfTemplate.length > 0 && (
                  <div className="mt-3 rounded-xl border border-dashed border-gray-300 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-600">{kind === 'exam' ? '문항' : '양식'} 미리보기</span>
                      <a
                        href={getTemplateKind(template) === TEMPLATE_KIND_QUESTION_SET ? `/admin/question-sets/${template.id}/edit` : `/admin/templates/${template.id}/edit`}
                        target="_blank" rel="noreferrer"
                        className="text-xs text-indigo-600 hover:text-indigo-800"
                      >
                        편집 ↗
                      </a>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(template.description || template.descriptionHtml) && <Chip>{getTemplateKind(template) === TEMPLATE_KIND_QUESTION_SET ? '공통 안내' : '양식 설명'}</Chip>}
                      {sectionsOfTemplate.map(s => (
                        <Chip key={s.id} tone={s.type === 'dataset' ? 'green' : s.type === 'experiment' ? 'blue' : 'gray'}>
                          {[s.groupLabel, s.heading].filter(Boolean).join(' · ') || '(제목 없음)'}
                          {s.type === 'dataset' && ' · 공동 데이터(자동)'}
                          {s.type === 'experiment' && ' · 실험 결과(자동)'}
                          {Number(s.maxScore) > 0 && ` ${s.maxScore}점`}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )}
              </StepCard>

              {/* ③ 실험 데이터 (보고서) */}
              {showExperimentStep && (
                <StepCard n={nextStep()} title="실험 데이터" sub="보고서에 자동으로 들어갈 데이터를 어디서 가져올지 고르세요. 둘 다 켜도 돼요.">
                  <div className="space-y-2.5">
                    <ToggleCard
                      checked={experimentEnabled}
                      onChange={setExperimentEnabled}
                      title="🔬 실험 도구 연결"
                      desc="학생이 실험 도구(영상 분석 · 소리 측정기)에서 낸 결과(그래프·측정값)를 보고서에 붙여요."
                    >
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select className={inputClass} value={experimentMode} onChange={e => setExperimentMode(e.target.value)}>
                          {Object.entries(EXPERIMENT_MODES).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                        <label className="flex items-center gap-2 text-sm text-gray-700">
                          <input type="checkbox" checked={experimentRequired} onChange={e => setExperimentRequired(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-indigo-600" />
                          실험 결과를 내야 보고서 제출 가능
                        </label>
                      </div>
                    </ToggleCard>
                    <ToggleCard
                      checked={dataEnabled}
                      onChange={setDataEnabled}
                      tone="green"
                      title="📊 공동 데이터 수집"
                      desc="모둠이 맡은 조건을 측정하고, 반 전체가 하나의 데이터표를 함께 써요."
                      action={dataEnabled && (
                        <button type="button" onClick={() => setDesignOpen(true)} className="rounded-xl border border-emerald-500 bg-white px-3.5 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-50">
                          설계 편집
                        </button>
                      )}
                    >
                      {designStats?.errors ? (
                        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">설계에 고칠 곳이 {designStats.errors.length}개 있어요 — [설계 편집]에서 확인하세요.</p>
                      ) : designStats && (
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <Stat label="실험" value={designStats.d.title || '(이름 없음)'} />
                          <Stat label="모둠 · 측정 행" value={`${designStats.d.teamCount}모둠 · ${designStats.rows}행`} />
                          <Stat label="모둠별로 나눠 맡기" value={designStats.split} />
                          <Stat label="모든 모둠이 재기" value={designStats.all} />
                        </div>
                      )}
                    </ToggleCard>
                  </div>
                </StepCard>
              )}

              {/* 채점 — 양식을 쓰는 종류(서술형 평가·보고서). 배점은 양식의 섹션마다 정한다. */}
              {usesTemplate && (
                <StepCard n={nextStep()} title="채점" sub={kind === 'exam' ? '서술형 평가는 기본으로 켜져 있어요. 배점은 문항 세트에서 정해요.' : '보고서도 섹션별 배점으로 채점할 수 있어요. 배점은 양식에서 정해요.'}>
                  <ToggleCard
                    checked={gradingEnabled}
                    onChange={setGradingEnabled}
                    title="배점·채점 사용"
                    desc={template
                      ? `배점 합계 ${scoreTotal}점${unscoredCount ? ` · 배점 없는 ${kind === 'exam' ? '문항' : '섹션'} ${unscoredCount}개` : ''} · 재생 화면에서 섹션별로 채점하고, 대시보드에서 점수를 보고 공개해요.`
                      : '양식을 고르면 배점 합계가 보여요.'}
                  >
                    {kind === 'report' && template && unscoredCount > 0 && !isEdit && getTemplateKind(template) === 'report' && (
                      <button type="button" onClick={() => openTemplateSheet()} className="mt-3 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
                        ✎ 이 배정용으로 고쳐서 배점 넣기
                      </button>
                    )}
                  </ToggleCard>
                </StepCard>
              )}

              {/* 진행 방식 */}
              <StepCard
                n={nextStep()}
                title="진행 방식"
                sub={kind === 'report' ? '보고서는 마감일만 정하면 돼요.' : '시험 운영에 필요한 설정이 모여 있어요.'}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>마감일 {kind !== 'report' && '(선택)'}</label>
                    <input type="date" className={inputClass} value={dueAtStr} onChange={e => setDueAtStr(e.target.value)} />
                  </div>
                  {isEdit && (
                    <div>
                      <label className={labelClass}>배정 상태</label>
                      <select className={inputClass} value={status} onChange={e => setStatus(e.target.value)}>
                        <option value="open">진행 중</option>
                        <option value="closed">마감</option>
                      </select>
                    </div>
                  )}
                </div>

                {kind === 'report' && !advancedOpen && !hasTimeLimit && !waitingRoomEnabled ? (
                  <button type="button" onClick={() => setAdvancedOpen(true)} className="mt-3 text-sm text-indigo-600 hover:text-indigo-800">
                    ▸ 고급: 제한시간 · 대기실 (보고서에는 보통 쓰지 않아요)
                  </button>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    <div className="rounded-xl border border-gray-200 px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mr-auto text-sm font-bold text-gray-800">⏱ 제한시간</span>
                        {[30, 45, 50, 60].map(m => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setTimeLimitMinutes(String(m))}
                            className={`rounded-full border px-3 py-1 text-xs ${Number(timeLimitMinutes) === m ? 'border-indigo-500 bg-indigo-50 font-bold text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                          >
                            {m}분
                          </button>
                        ))}
                        <input type="number" min="1" className="w-20 rounded-lg border border-gray-200 px-2 py-1 text-xs" value={timeLimitMinutes} onChange={e => setTimeLimitMinutes(e.target.value)} placeholder="직접(분)" aria-label="제한시간(분)" />
                        {hasTimeLimit && <button type="button" onClick={() => setTimeLimitMinutes('')} className="text-xs text-gray-400 underline hover:text-gray-600">없음</button>}
                      </div>
                      <p className="mt-1.5 text-xs text-gray-500">
                        {waitingRoomEnabled ? '"평가 시작"을 누른 순간부터 모든 학생이 같은 시간을 재요.' : '학생마다 처음 들어온 순간부터 재요.'}
                        {' '}시간이 끝나면 그때까지 쓴 내용으로 자동 제출돼요. 진행 중에 바꾸면 학생 화면에 바로 반영돼요.
                      </p>
                    </div>
                    <ToggleCard
                      checked={waitingRoomEnabled}
                      onChange={setWaitingRoomEnabled}
                      title="⏳ 대기실 (평가 시작 전 준비 시간)"
                      desc={`접속해도 문항이 안 보이고 연습 입력창${kind === 'exam' && calculatorEnabled ? '과 계산기' : ''}만 써요. 대시보드에서 "평가 시작"을 누르면 열려요.`}
                    />
                    {!experimentEnabled && (
                      <ToggleCard
                        checked={focusGuardEnabled}
                        onChange={setFocusGuardEnabled}
                        disabled={!hasTimeLimit}
                        title="🚨 화면 이탈 감지"
                        desc={hasTimeLimit
                          ? '평가를 시작할 때 전체화면으로 바꾸고, 다른 탭·앱으로 나가면 횟수와 시간을 기록해 대시보드에 알려요.'
                          : '제한시간을 정하면 쓸 수 있어요.'}
                      />
                    )}
                    {kind === 'exam' && (
                      <ToggleCard
                        checked={calculatorEnabled}
                        onChange={setCalculatorEnabled}
                        title="🧮 공학용 계산기"
                        desc="학생 화면 옆에 계산기를 띄워요(좁은 화면에서는 버튼으로 열고 닫아요). 대기실에서도 연습할 수 있어요."
                      />
                    )}
                  </div>
                )}
              </StepCard>

              {/* 게시 */}
              <StepCard n={nextStep()} title="게시" sub={isEdit ? '제목' : '제목과 Google Classroom 게시'}>
                <label className={labelClass}>배정 제목</label>
                <input className={inputClass} value={title} onChange={e => setTitle(e.target.value)} placeholder={kind === 'report' ? '예: 단진자 공동 실험 보고서' : '예: 2학기 서술형 평가 — 전기장과 축전기'} />

                {/* Classroom 연동은 새로 만들 때만 이 화면에서 설정한다. 기존 배정에 나중에 연결하는
                    것은 대시보드(AssignmentDashboard.jsx)에서 하며, 거기서도 예약 게시를 걸 수 있다. */}
                {!isEdit && (
                  <div className="mt-3">
                    <ToggleCard
                      checked={classroomEnabled}
                      onChange={setClassroomEnabled}
                      disabled={!hasClassroomConfig()}
                      title="🎓 Google Classroom에도 게시"
                      desc={hasClassroomConfig() ? '같은 과제를 여러 반에 동시에 게시할 수 있어요.' : 'VITE_GOOGLE_CLIENT_ID가 설정되지 않아 쓸 수 없어요. 링크를 직접 공유해 주세요.'}
                    >
                      <div className="mt-3 space-y-3">
                        {!courses ? (
                          <button type="button" onClick={handleConnectClassroom} disabled={connecting} className="w-full rounded-xl border border-gray-200 py-2.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-40">
                            {connecting ? '연결 중…' : 'Classroom 연결하기'}
                          </button>
                        ) : courses.length === 0 ? (
                          <p className="text-xs text-gray-500">담당 중인 활성 수업이 없습니다.</p>
                        ) : (
                          <>
                            <div className="flex flex-wrap gap-2">
                              {courses.map(c => {
                                const on = selectedCourseIds.includes(c.id)
                                return (
                                  <label key={c.id} className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
                                    <input type="checkbox" checked={on} onChange={() => toggleCourseSelected(c.id)} className="h-4 w-4 rounded border-gray-300 text-indigo-600" />
                                    {c.name}
                                  </label>
                                )
                              })}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {[['now', '지금 게시'], ['scheduled', '예약 게시']].map(([value, label]) => (
                                <button
                                  key={value}
                                  type="button"
                                  onClick={() => setPublishMode(value)}
                                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${publishMode === value ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                                >
                                  {label}
                                </button>
                              ))}
                              {publishMode === 'scheduled' && (
                                <input type="datetime-local" className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm" value={scheduledAtStr} min={nowForDatetimeLocal()} onChange={e => setScheduledAtStr(e.target.value)} aria-label="예약 게시 시각" />
                              )}
                            </div>
                            {publishMode === 'scheduled' && <p className="text-xs text-gray-500">그 시각까지 Classroom에 초안으로 있다가 자동으로 학생들에게 공개돼요.</p>}
                          </>
                        )}
                        {classroomError && <p className="text-xs text-red-500">{classroomError}</p>}
                      </div>
                    </ToggleCard>
                  </div>
                )}
              </StepCard>

              <button
                onClick={handleSave}
                disabled={!canSave}
                className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40 lg:hidden"
              >
                {saveLabel}
              </button>
            </>
          )}
        </div>

        {/* 요약 패널 */}
        <aside className="space-y-3 lg:sticky lg:top-20">
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <p className="text-xs font-bold text-gray-500">요약</p>
            {kindPicked ? (
              <>
                <p className="mb-3 mt-0.5 text-[17px] font-bold text-gray-900">{kindInfo.icon} {kindInfo.label}</p>
                <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-y-1.5 text-[13px]">
                  {usesTemplate && <SummaryRow label={kind === 'exam' ? '문항' : '양식'} value={template ? `${template.title} (${sectionsOfTemplate.length})` : '—'} />}
                  {(responseType === 'essay' || passageId) && <SummaryRow label="지문" value={passages.find(p => p.id === passageId)?.title || '—'} />}
                  {showExperimentStep && (
                    <SummaryRow
                      label="실험 데이터"
                      value={[experimentEnabled && (experimentTool({ mode: experimentMode }) === 'sound-lab' ? '소리 측정' : '영상 분석'), dataEnabled && (designStats?.rows ? `공동 데이터 · ${designStats.d.teamCount}모둠 ${designStats.rows}행` : '공동 데이터')].filter(Boolean).join(' + ') || '없음'}
                    />
                  )}
                  {usesTemplate && <SummaryRow label="채점" value={gradingEnabled ? (template ? `${scoreTotal}점` : '켜짐') : '안 함'} />}
                  <SummaryRow label="시간" value={hasTimeLimit ? `${timeLimitMinutes}분${waitingRoomEnabled ? ' · 대기실에서 함께 시작' : ''}` : (waitingRoomEnabled ? '대기실 · 제한 없음' : '제한 없음')} />
                  {kind !== 'report' && hasTimeLimit && !experimentEnabled && <SummaryRow label="감독" value={focusGuardEnabled ? '화면 이탈 감지' : '없음'} />}
                  {kind === 'exam' && calculatorEnabled && <SummaryRow label="도구" value="공학용 계산기" />}
                  <SummaryRow label="마감" value={dueAtStr ? new Date(`${dueAtStr}T00:00:00`).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' }) : '없음'} />
                  {!isEdit && <SummaryRow label="게시" value={classroomEnabled && selectedCourseIds.length ? `Classroom ${selectedCourseIds.length}개 반 · ${publishMode === 'now' ? '지금' : '예약'}` : '링크로 공유'} />}
                </dl>
              </>
            ) : (
              <p className="mt-1 text-sm text-gray-500">왼쪽에서 과제 종류를 고르세요.</p>
            )}
            <button
              onClick={handleSave}
              disabled={!canSave}
              className="mt-4 hidden w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40 lg:block"
            >
              {saveLabel}
            </button>
          </div>

          {checks.length > 0 && (
            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <p className="mb-2 text-xs font-bold text-gray-500">설정 확인</p>
              <ul className="space-y-2 text-[13px]">
                {checks.map((c, i) => (
                  <li
                    key={i}
                    className={c.level === 'warn' ? 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900'
                      : c.level === 'info' ? 'rounded-lg bg-gray-50 px-3 py-2 text-gray-700'
                      : 'flex gap-2 text-emerald-800'}
                  >
                    {c.level === 'ok' && <span aria-hidden="true">✓</span>}
                    <span>{c.text}</span>
                    {c.link && <a href={c.link} target="_blank" rel="noreferrer" className="ml-1 font-semibold underline">{c.linkText} ↗</a>}
                    {c.action && (
                      <button type="button" onClick={c.action.onClick} className="mt-1.5 block rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100">
                        {c.action.label}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </main>

      {templateSheet && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => !templateSaving && setTemplateSheet(null)}>
          <div className="flex h-full w-full max-w-4xl flex-col bg-canvas shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-gray-200 bg-white px-5 py-4">
              <div>
                <p className="text-lg font-bold text-gray-900">{templateSheet.editingId ? '이 배정용 양식 고치기' : templateSheet.fromPreset ? '예시에서 보고서 양식 만들기' : '이 배정용으로 고치기'}</p>
                <p className="text-xs text-gray-500">
                  {templateSheet.editingId
                    ? '이 배정을 위해 만든 양식이에요. 고친 내용이 이 양식에 바로 저장돼요.'
                    : '저장하면 새 양식으로 만들어져 이 배정에 연결돼요. 원래 양식은 그대로 남아요.'}
                </p>
              </div>
              <button type="button" onClick={() => setTemplateSheet(null)} disabled={templateSaving} className="ml-auto text-2xl leading-none text-gray-400 hover:text-gray-700" aria-label="닫기">×</button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <ReportTemplateForm
                form={templateSheet.form}
                setForm={updater => setTemplateSheet(prev => ({ ...prev, form: typeof updater === 'function' ? updater(prev.form) : updater }))}
                titlePlaceholder="예: 단진자 공동 실험 보고서"
                rubrics={templateSheet.rubrics}
                onRubric={(id, rubric) => setTemplateSheet(prev => ({ ...prev, rubrics: { ...prev.rubrics, [id]: rubric } }))}
                descriptionAction={dataEnabled && (
                  <button type="button" onClick={fillOverviewFromDesign} className="mt-1.5 rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
                    📊 설계에서 실험 개요 채우기
                  </button>
                )}
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-200 bg-white px-5 py-3">
              <button type="button" onClick={() => setTemplateSheet(null)} disabled={templateSaving} className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm text-gray-600 hover:bg-gray-50">취소</button>
              <button type="button" onClick={saveTemplateSheet} disabled={templateSaving} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
                {templateSaving ? '저장 중…' : templateSheet.editingId ? '저장' : '새 양식으로 저장하고 연결'}
              </button>
            </div>
          </div>
        </div>
      )}

      {designOpen && (
        <DesignSheet design={dataDesign} onChange={setDataDesign} onClose={() => setDesignOpen(false)} locked={isEdit} />
      )}
    </div>
  )
}

// ── 과제 종류 — 저장 형식(responseType)은 그대로, 화면에서만 목적별로 보여 준다 ──
const TASK_KINDS = [
  { id: 'exam', type: 'essay_calculator', icon: '📝', label: '서술형 평가', desc: '시험. 문항 세트, 제한시간·대기실·이탈 감지, 채점' },
  { id: 'report', type: 'structured', icon: '🔬', label: '탐구·실험 보고서', desc: '보고서 양식 + 실험 데이터(실험 도구·공동 데이터), 마감일, 채점(선택)' },
  { id: 'essay', type: 'essay', icon: '✍️', label: '지문 논술', desc: '지문을 읽고 한 칸에 자유 서술, 목표 분량' }
]
const KIND_BY_TYPE = { essay_calculator: 'exam', structured: 'report', essay: 'essay' }

function StepCard({ n, title, sub, compact = false, children }) {
  return (
    <section className={`rounded-2xl border border-gray-200 bg-white ${compact ? 'px-5 py-3.5' : 'p-5'}`}>
      <div className={`flex items-start gap-3 ${compact ? '' : 'mb-4'}`}>
        <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${compact ? 'bg-indigo-100 text-indigo-700' : 'bg-indigo-600 text-white'}`}>{n}</span>
        {compact ? <div className="min-w-0 flex-1 pt-0.5">{children}</div> : (
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900">{title}</h2>
            {sub && <p className="text-xs text-gray-500">{sub}</p>}
          </div>
        )}
      </div>
      {!compact && children}
    </section>
  )
}

function ToggleCard({ checked, onChange, title, desc, disabled = false, tone = 'indigo', action = null, children = null }) {
  const onStyle = tone === 'green' ? 'border-2 border-emerald-500 bg-emerald-50/60' : 'border-2 border-indigo-400 bg-indigo-50/50'
  return (
    <div className={`rounded-xl px-4 py-3 ${checked && !disabled ? onStyle : 'border border-gray-200'} ${disabled ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-3">
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
          <span className="relative inline-flex flex-shrink-0">
            <input type="checkbox" className="peer sr-only" checked={checked && !disabled} disabled={disabled} onChange={e => onChange(e.target.checked)} />
            <span className={`h-6 w-10 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-300 ${checked && !disabled ? (tone === 'green' ? 'bg-emerald-600' : 'bg-indigo-600') : 'bg-gray-300'}`} />
            <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white transition-all ${checked && !disabled ? 'left-[19px]' : 'left-[3px]'}`} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-gray-900">{title}</span>
            {desc && <span className="block text-xs text-gray-500">{desc}</span>}
          </span>
        </label>
        {action}
      </div>
      {checked && !disabled && children}
    </div>
  )
}

function Chip({ tone = 'gray', children }) {
  const style = tone === 'green' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : tone === 'blue' ? 'border-sky-200 bg-sky-50 text-sky-800'
    : 'border-gray-200 bg-gray-50 text-gray-700'
  return <span className={`rounded-full border px-2.5 py-1 text-xs ${style}`}>{children}</span>
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-white px-3 py-2">
      <p className="text-[11px] text-gray-500">{label}</p>
      <p className="truncate text-sm font-bold text-gray-900" title={value}>{value}</p>
    </div>
  )
}

function SummaryRow({ label, value }) {
  return (
    <>
      <dt className="text-gray-500">{label}</dt>
      <dd className="m-0 text-gray-900">{value}</dd>
    </>
  )
}

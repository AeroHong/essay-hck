import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../App.jsx'
import { getTemplate, createTemplate, updateTemplate, getTemplateKind, TEMPLATE_KIND_QUESTION_SET } from '../../../services/reportTemplates.js'
import { getTemplateRubrics, saveTemplateRubrics } from '../../../services/rubrics.js'
import { finishRubrics } from '../../../utils/grading.js'
import AppHeader from '../../../components/brand/AppHeader.jsx'
import ReportTemplateForm, { emptyReportForm, toEditorForm, formToTemplate } from '../../../components/templates/ReportTemplateForm.jsx'
import { REPORT_TEMPLATE_PRESETS } from '../../../utils/templatePresets.js'

export default function TemplateEditor() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { templateId } = useParams()
  const isEdit = Boolean(templateId)
  const [form, setForm] = useState(emptyReportForm)
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [accessDenied, setAccessDenied] = useState(false)
  // 응답 id → 모범답안·채점 기준. 학생도 읽는 양식 문서와 따로 저장한다(services/rubrics.js)
  const [rubrics, setRubrics] = useState({})
  const [rubricError, setRubricError] = useState(false) // 못 불러왔으면 저장할 때 덮어쓰지 않는다
  const createdIdRef = useRef('') // 양식은 저장됐는데 기준 저장이 실패했을 때, 다시 눌러도 양식이 두 개 생기지 않게

  useEffect(() => {
    if (!isEdit) return
    getTemplate(templateId).then(async t => {
      // 본인이 만든 양식만 수정할 수 있다 — 저장 자체는 firestore.rules가 막지만, 편집
      // 가능한 것처럼 보이다 저장에서만 실패하면 혼란스럽다.
      if (t && t.createdBy !== user.uid) {
        setAccessDenied(true)
        setLoading(false)
        return
      }
      // 서술형 문항 세트는 문항 본문(promptHtml)이 있어 이 화면에서 저장하면 날아간다 —
      // 전용 편집기로 보낸다.
      if (t && getTemplateKind(t) === TEMPLATE_KIND_QUESTION_SET) {
        navigate(`/admin/question-sets/${templateId}/edit`, { replace: true })
        return
      }
      if (t) {
        setForm(toEditorForm(t))
        try {
          setRubrics(await getTemplateRubrics(templateId))
        } catch (err) {
          console.error('채점 기준 조회 실패:', err)
          setRubricError(true)
        }
      }
      setLoading(false)
    })
  }, [isEdit, templateId, user, navigate])

  function loadPreset(key) {
    const hasContent = form.title.trim() || form.sections.some(s => s.heading.trim() || s.guidance.trim())
    if (hasContent && !window.confirm(`'${REPORT_TEMPLATE_PRESETS[key].label}' 예시로 바꿀까요? 지금 적은 내용은 사라집니다.`)) return
    setForm(toEditorForm(REPORT_TEMPLATE_PRESETS[key].template))
  }

  async function handleSave() {
    const { payload, error } = formToTemplate(form)
    if (error) { alert(error); return }
    setSaving(true)
    try {
      let id = templateId || createdIdRef.current
      if (id) await updateTemplate(id, payload)
      else id = createdIdRef.current = await createTemplate(payload)
      if (!rubricError) {
        try {
          await saveTemplateRubrics(id, finishRubrics(rubrics, payload.sections))
        } catch (err) {
          console.error('채점 기준 저장 실패:', err)
          alert('양식은 저장했지만 모범답안·채점 기준을 저장하지 못했습니다. 저장을 다시 눌러 주세요.')
          return
        }
      }
      navigate('/admin/templates')
    } catch (err) {
      console.error('양식 저장 실패:', err)
      alert('저장 중 오류가 발생했습니다.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-canvas">
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (accessDenied) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-canvas px-4">
        <div className="text-center">
          <p className="text-gray-500 mb-4">다른 교사가 만든 양식이라 수정할 수 없습니다.</p>
          <button onClick={() => navigate('/admin/templates')} className="text-indigo-600 text-sm underline">돌아가기</button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <AppHeader title={isEdit ? '양식 수정' : '새 양식 만들기'} onBack={() => navigate('/admin/templates')} />

      <main className="flex-1 p-5 max-w-3xl mx-auto w-full space-y-6">
        {!isEdit && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-3">
            <span className="text-xs font-bold text-gray-600">예시에서 시작</span>
            {Object.entries(REPORT_TEMPLATE_PRESETS).map(([key, p]) => (
              <button key={key} type="button" onClick={() => loadPreset(key)} className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-700 hover:bg-gray-50" title={p.hint}>
                {p.label}
              </button>
            ))}
          </div>
        )}

        <ReportTemplateForm form={form} setForm={setForm} rubrics={rubricError ? null : rubrics} onRubric={(id, r) => setRubrics(prev => ({ ...prev, [id]: r }))} />

        <div className="flex gap-2 pt-2">
          <button onClick={() => navigate('/admin/templates')} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50">
            취소
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold disabled:opacity-40 transition-colors"
          >
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </main>
    </div>
  )
}

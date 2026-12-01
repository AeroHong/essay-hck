import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../../App.jsx'
import { getTemplate, createTemplate, updateTemplate, getTemplateKind, TEMPLATE_KIND_QUESTION_SET } from '../../../services/reportTemplates.js'
import AppHeader from '../../../components/brand/AppHeader.jsx'
import { isAutoSection } from '../../../utils/sectionTypes.js'

function makeSectionId() {
  return `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

// 편집기 전용 그룹 키(_g) — 저장 데이터는 예전처럼 섹션마다 groupLabel만 갖고, 학생 화면·인쇄는 '연속된 같은
// groupLabel'을 한 묶음으로 보여준다. 편집기에서 라벨을 글자 단위로 고치는 동안 옆 그룹과 라벨이 잠깐 같아져
// (예: 둘 다 빈칸) 묶음이 합쳐져 버리지 않도록, 편집 중 묶음은 라벨이 아니라 이 키로 판단한다. 저장할 때 뺀다.
let groupSeq = 0
function makeGroupKey() {
  groupSeq += 1
  return `g${groupSeq}`
}

function emptySection(groupKey = makeGroupKey(), groupLabel = '') {
  return { id: makeSectionId(), _g: groupKey, type: 'text', groupLabel, heading: '', guidance: '', required: true, wordLimitGuide: null, maxScore: null }
}

/** 불러온 섹션에 그룹 키를 붙인다 — 연속해서 groupLabel이 같으면 같은 묶음(학생 화면과 같은 규칙, 빈 라벨은 각자 따로). */
function withGroupKeys(sections) {
  let prevLabel = null
  let key = null
  return sections.map(sec => {
    const label = (sec.groupLabel || '').trim()
    if (key === null || !label || label !== prevLabel) key = makeGroupKey()
    prevLabel = label
    return { ...sec, groupLabel: sec.groupLabel || '', _g: key }
  })
}

/** 섹션 배열 → 연속된 같은 _g 묶음 목록 [{ key, label, items: [{ sec, idx }] }] */
function toGroups(sections) {
  const groups = []
  sections.forEach((sec, idx) => {
    const last = groups[groups.length - 1]
    if (last && last.key === sec._g) last.items.push({ sec, idx })
    else groups.push({ key: sec._g, label: sec.groupLabel, items: [{ sec, idx }] })
  })
  return groups
}

const emptyForm = { title: '', description: '', sections: [emptySection()] }

export default function TemplateEditor() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { templateId } = useParams()
  const isEdit = Boolean(templateId)
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [accessDenied, setAccessDenied] = useState(false)

  useEffect(() => {
    if (!isEdit) return
    getTemplate(templateId).then(t => {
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
      if (t) setForm({ ...emptyForm, ...t, sections: t.sections?.length ? withGroupKeys(t.sections) : [emptySection()] })
      setLoading(false)
    })
  }, [isEdit, templateId, user, navigate])

  function set(key, value) {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  function setSection(idx, patch) {
    setForm(prev => ({
      ...prev,
      sections: prev.sections.map((s, i) => i === idx ? { ...s, ...patch } : s)
    }))
  }

  /** 그룹 라벨은 그룹 위에서 한 번만 입력 — 묶인 응답 전체에 똑같이 들어간다. */
  function setGroupLabel(groupKey, groupLabel) {
    setForm(prev => ({
      ...prev,
      sections: prev.sections.map(s => s._g === groupKey ? { ...s, groupLabel } : s)
    }))
  }

  function addGroup() {
    setForm(prev => ({ ...prev, sections: [...prev.sections, emptySection()] }))
  }

  /** 그룹 맨 끝에 응답 칸 하나 — 그룹 라벨은 자동으로 같게 */
  function addToGroup(groupKey) {
    setForm(prev => {
      const lastIdx = prev.sections.map(s => s._g).lastIndexOf(groupKey)
      if (lastIdx < 0) return prev
      const next = [...prev.sections]
      next.splice(lastIdx + 1, 0, emptySection(groupKey, prev.sections[lastIdx].groupLabel))
      return { ...prev, sections: next }
    })
  }

  function removeSection(idx) {
    setForm(prev => ({ ...prev, sections: prev.sections.filter((_, i) => i !== idx) }))
  }

  function removeGroup(groupKey) {
    const items = form.sections.filter(s => s._g === groupKey)
    const hasContent = items.some(s => s.heading.trim() || s.guidance.trim() || isAutoSection(s))
    if (hasContent && !window.confirm(`이 그룹의 응답 ${items.length}개를 모두 삭제할까요?`)) return
    setForm(prev => ({ ...prev, sections: prev.sections.filter(s => s._g !== groupKey) }))
  }

  /** 같은 그룹 안에서만 위아래로 옮긴다(그룹을 넘나들면 라벨이 섞인다). */
  function moveSection(idx, dir) {
    setForm(prev => {
      const next = [...prev.sections]
      const target = idx + dir
      if (target < 0 || target >= next.length || next[target]._g !== next[idx]._g) return prev
      ;[next[idx], next[target]] = [next[target], next[idx]]
      return { ...prev, sections: next }
    })
  }

  /** 그룹 통째로 위아래 그룹과 자리를 바꾼다. */
  function moveGroup(groupKey, dir) {
    setForm(prev => {
      const groups = toGroups(prev.sections)
      const gi = groups.findIndex(g => g.key === groupKey)
      const target = gi + dir
      if (gi < 0 || target < 0 || target >= groups.length) return prev
      ;[groups[gi], groups[target]] = [groups[target], groups[gi]]
      return { ...prev, sections: groups.flatMap(g => g.items.map(it => it.sec)) }
    })
  }

  async function handleSave() {
    if (!form.title.trim()) { alert('양식 제목을 입력해주세요.'); return }
    const sections = form.sections
      .filter(s => s.heading.trim() || s.groupLabel.trim() || isAutoSection(s))
      .map(s => ({
        id: s.id,
        // 'experiment': 학생이 Motion Tracker에서 제출한 실험 결과가 자동으로 들어가는 섹션 (입력란 없음)
        // 'dataset': 공동 데이터 수집의 학급 데이터표가 자동으로 들어가는 섹션 (입력란 없음)
        type: isAutoSection(s) ? s.type : 'text',
        groupLabel: s.groupLabel.trim(),
        heading: s.heading.trim(),
        guidance: s.guidance.trim(),
        required: !!s.required,
        wordLimitGuide: s.wordLimitGuide ? Number(s.wordLimitGuide) : null,
        maxScore: s.maxScore ? Number(s.maxScore) : null
      }))
    if (sections.length === 0) { alert('섹션을 하나 이상 입력해주세요.'); return }

    setSaving(true)
    try {
      const payload = { title: form.title.trim(), description: form.description, sections }
      if (isEdit) {
        await updateTemplate(templateId, payload)
      } else {
        await createTemplate(payload)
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

  const inputClass = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'
  const labelClass = 'block text-xs font-bold text-gray-600 mb-1.5'
  const groups = toGroups(form.sections)

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <AppHeader title={isEdit ? '양식 수정' : '새 양식 만들기'} onBack={() => navigate('/admin/templates')} />

      <main className="flex-1 p-5 max-w-3xl mx-auto w-full space-y-6">
        <div>
          <label className={labelClass}>양식 제목</label>
          <input className={inputClass} value={form.title} onChange={e => set('title', e.target.value)} placeholder="예: 수학 주제형 탐구 보고서" />
        </div>

        <div>
          <label className={labelClass}>양식 설명 (선택, 학생 화면 상단에 표시)</label>
          <textarea className={`${inputClass} resize-none`} rows={2} value={form.description} onChange={e => set('description', e.target.value)} placeholder="이 보고서 양식에 대한 간단한 안내" />
          <p className="mt-1 text-xs text-gray-400">
            링크를 넣으려면 URL을 그대로 쓰거나, [설명 글자](https://주소) 형식으로 써서 원하는 글자에 링크를 걸 수 있습니다.
          </p>
        </div>

        <div>
          <label className={labelClass}>섹션 (학생이 채울 항목들, 순서대로 표시됩니다)</label>
          <p className="mb-2 text-xs text-gray-400">
            그룹 하나가 큰 제목(예: "Ⅲ. 분석")이고, 그 안의 응답마다 소제목과 입력칸이 하나씩 생깁니다.
          </p>
          <div className="space-y-4">
            {groups.map((g, gi) => (
              <div key={g.key} className="rounded-2xl border-2 border-indigo-100 bg-indigo-50/40 p-3 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="flex-shrink-0 text-xs font-bold text-indigo-400">그룹 {gi + 1}</span>
                  <input
                    className={`${inputClass} bg-white font-semibold`}
                    value={g.label}
                    onChange={e => setGroupLabel(g.key, e.target.value)}
                    placeholder="그룹 라벨 (선택, 예: Ⅲ. 분석 — 비우면 큰 제목 없이 표시)"
                  />
                  <div className="flex flex-shrink-0 items-center gap-0.5">
                    <button onClick={() => moveGroup(g.key, -1)} disabled={gi === 0} title="그룹을 위로" className="text-indigo-300 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-indigo-300 px-1.5">▲</button>
                    <button onClick={() => moveGroup(g.key, 1)} disabled={gi === groups.length - 1} title="그룹을 아래로" className="text-indigo-300 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-indigo-300 px-1.5">▼</button>
                    <button onClick={() => removeGroup(g.key)} title="그룹 삭제" className="text-indigo-300 hover:text-red-500 px-1.5">✕</button>
                  </div>
                </div>

                {g.items.map(({ sec: s, idx }, ii) => (
                  <div key={s.id} className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-400">응답 {ii + 1}</span>
                      <div className="flex items-center gap-1">
                        <button onClick={() => moveSection(idx, -1)} disabled={ii === 0} title="위로" className="text-gray-300 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-gray-300 px-1.5">▲</button>
                        <button onClick={() => moveSection(idx, 1)} disabled={ii === g.items.length - 1} title="아래로" className="text-gray-300 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-gray-300 px-1.5">▼</button>
                        <button onClick={() => removeSection(idx)} title="응답 삭제" className="text-gray-300 hover:text-red-500 px-1.5">✕</button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-gray-400">응답 종류</span>
                      {[['text', '✍ 서술 입력'], ['experiment', '🎥 실험 결과 (자동 삽입)'], ['dataset', '📊 공동 데이터 (자동 삽입)']].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setSection(idx, { type: value })}
                          className={`rounded-full border px-3 py-1 text-xs font-medium ${
                            (s.type || 'text') === value ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {s.type === 'experiment' && (
                      <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
                        학생이 Motion Tracker에서 "과제에 결과 제출"을 하면 이 자리에 실험 보고서(궤적·그래프·회귀·데이터표, 학생이 정한 배치 그대로)가 자동으로 들어갑니다.
                        배정에서 "🎥 실험 연결"을 켜야 동작합니다.
                      </p>
                    )}

                    <div>
                      <label className="block text-xs text-gray-400 mb-1">소제목 (선택 — 비우면 그룹 라벨 아래 입력칸만 보입니다)</label>
                      <input className={inputClass} value={s.heading} onChange={e => setSection(idx, { heading: e.target.value })} placeholder="예: 수평 방향 운동" />
                    </div>

                    <div>
                      <label className="block text-xs text-gray-400 mb-1">안내 문구 (학생에게 보여줄 설명)</label>
                      <textarea className={`${inputClass} resize-none`} rows={2} value={s.guidance} onChange={e => setSection(idx, { guidance: e.target.value })} placeholder="예: 내가 탐구하고 싶은 주제를 한 문장으로 표현한다." />
                    </div>

                    {s.type === 'dataset' && (
                      <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                        배정에서 "📊 공동 데이터 수집"을 켜면, 이 자리에 학생이 속한 반의 학급 데이터표(진행률·필터·CSV/XLSX 내려받기)가 자동으로 들어갑니다.
                        측정값 입력은 학생 화면의 [데이터 입력·보기]에서 합니다.
                      </p>
                    )}

                    {!isAutoSection(s) && <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-1.5 text-xs text-gray-600">
                        <input type="checkbox" checked={s.required} onChange={e => setSection(idx, { required: e.target.checked })} />
                        필수 항목
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-400">분량 가이드(자, 선택)</span>
                        <input
                          type="number"
                          className={`${inputClass} w-24`}
                          value={s.wordLimitGuide ?? ''}
                          onChange={e => setSection(idx, { wordLimitGuide: e.target.value })}
                          placeholder="예: 200"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-gray-400">배점(선택, "서술형 평가-문항" 채점에 사용)</span>
                        <input
                          type="number"
                          className={`${inputClass} w-20`}
                          value={s.maxScore ?? ''}
                          onChange={e => setSection(idx, { maxScore: e.target.value })}
                          placeholder="예: 10"
                        />
                      </div>
                    </div>}
                  </div>
                ))}

                <button onClick={() => addToGroup(g.key)} className="w-full rounded-xl border border-dashed border-indigo-200 py-2 text-xs font-medium text-indigo-500 hover:bg-white hover:text-indigo-700">
                  + 이 그룹에 응답 추가
                </button>
              </div>
            ))}
          </div>
          <button onClick={addGroup} className="mt-3 text-xs text-indigo-600 hover:text-indigo-800 font-medium">+ 새 그룹 추가</button>
        </div>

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

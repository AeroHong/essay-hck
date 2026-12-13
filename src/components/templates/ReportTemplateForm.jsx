import React from 'react'
import { isAutoSection } from '../../utils/sectionTypes.js'
import RubricField from '../grading/RubricField.jsx'
import { normalizeTableSpec, linesToList, listToLines } from '../../utils/tableAnswer.js'

// 보고서 양식 편집 폼(제목·설명·그룹/응답) — 양식 편집 화면(TemplateEditor)과 배정 화면의
// '이 배정용으로 고치기' 시트가 같이 쓴다. 상태(form)는 부르는 쪽이 갖고, 여기서는 그리고 고치기만 한다.

export function makeSectionId() {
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


export function emptyReportForm() {
  return { title: '', description: '', sections: [emptySection()] }
}

/** 저장된 양식 → 편집 폼 */
export function toEditorForm(t) {
  return { title: t?.title || '', description: t?.description || '', sections: t?.sections?.length ? withGroupKeys(t.sections) : [emptySection()] }
}

/** 편집 폼 → 저장할 값 { payload } 또는 { error } */
export function formToTemplate(form) {
  if (!form.title.trim()) return { error: '양식 제목을 입력해주세요.' }
  const sections = form.sections
    .filter(s => s.heading.trim() || s.groupLabel.trim() || isAutoSection(s) || s.type === 'table')
    .map(s => ({
      id: s.id,
      // 'experiment'(Motion Tracker 실험 결과)·'dataset'(공동 데이터 학급 데이터표)은 입력란 없이 자동으로 채워진다
      type: isAutoSection(s) || s.type === 'table' ? s.type : 'text',
      // 표 입력: 행·열 제목(utils/tableAnswer.js)
      ...(s.type === 'table' ? { table: normalizeTableSpec(s.table) } : {}),
      groupLabel: s.groupLabel.trim(),
      heading: s.heading.trim(),
      guidance: s.guidance.trim(),
      required: !!s.required,
      wordLimitGuide: s.wordLimitGuide ? Number(s.wordLimitGuide) : null,
      maxScore: s.maxScore ? Number(s.maxScore) : null
    }))
  if (sections.length === 0) return { error: '섹션을 하나 이상 입력해주세요.' }
  return { payload: { title: form.title.trim(), description: form.description, sections } }
}

/** 폼에 그룹 하나를 덧붙인다(이미 같은 종류 섹션이 있으면 그대로) — 예: 공동 데이터 섹션 넣기 */
export function addAutoSectionGroup(form, type, groupLabel) {
  if (form.sections.some(s => s.type === type)) return form
  const sec = { ...emptySection(makeGroupKey(), groupLabel), type, required: false }
  // 첫 번째 서술 그룹 다음(보통 'Ⅰ. …' 뒤)에 넣는다 — 없으면 맨 앞
  const groups = toGroups(form.sections)
  const at = groups.length > 1 ? groups[0].items.length : 0
  const next = [...form.sections]
  next.splice(at, 0, sec)
  return { ...form, sections: next }
}

/**
 * @param {{form, setForm, descriptionAction?: React.ReactNode, titlePlaceholder?: string}} props
 */
/**
 * @param {Object<string, object>|null} [rubrics] 응답 id → 모범답안·채점 기준. 주면 배점을 넣은 응답 아래에 기준 칸이 나온다
 * @param {(id:string, rubric:object)=>void} [onRubric]
 */
export default function ReportTemplateForm({ form, setForm, descriptionAction = null, titlePlaceholder = '예: 수학 주제형 탐구 보고서', rubrics = null, onRubric }) {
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

  const inputClass = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'
  const labelClass = 'block text-xs font-bold text-gray-600 mb-1.5'
  const groups = toGroups(form.sections)
  // 배점 합계 — 칸에 적는 대로 바로 보이게. 숫자가 아닌 칸은 0으로 친다(저장할 때도 숫자만 남음)
  const scoreOf = sec => (Number(sec.maxScore) > 0 ? Number(sec.maxScore) : 0)
  const totalScore = form.sections.reduce((sum, sec) => sum + scoreOf(sec), 0)
  const scoredCount = form.sections.filter(sec => scoreOf(sec) > 0).length

  return (
    <div className="space-y-6">
        <div>
          <label className={labelClass}>양식 제목</label>
          <input className={inputClass} value={form.title} onChange={e => set('title', e.target.value)} placeholder={titlePlaceholder} />
        </div>

        <div>
          <label className={labelClass}>양식 설명 (선택, 학생 화면 상단에 표시)</label>
          <textarea className={`${inputClass} resize-y`} rows={Math.min(12, Math.max(2, form.description.split('\n').length))} value={form.description} onChange={e => set('description', e.target.value)} placeholder="이 보고서 양식에 대한 간단한 안내" />
          {descriptionAction}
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
                  {totalScore > 0 && (
                    <span className="flex-shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-indigo-500" title="이 그룹의 배점 합계">
                      {g.items.reduce((sum, it) => sum + scoreOf(it.sec), 0)}점
                    </span>
                  )}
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
                      {[['text', '✍ 서술 입력'], ['table', '📋 표 입력'], ['experiment', '🔬 실험 결과 (자동 삽입)'], ['dataset', '📊 공동 데이터 (자동 삽입)']].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setSection(idx, value === 'table' && !s.table
                            ? { type: value, table: { corner: '', columns: ['측정값'], rows: ['', '', ''] } }
                            : { type: value })}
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
                        학생이 실험 도구에서 "과제에 결과 제출"을 하면 이 자리에 실험 결과가 자동으로 들어갑니다 — 영상 분석은 궤적·그래프·회귀·데이터표, 소리 측정기는 진동수-세기 그래프와 공명 진동수 후보.
                        배정에서 "🔬 실험 도구 연결"을 켜야 동작합니다.
                      </p>
                    )}

                    {s.type === 'table' && <TableSpecEditor spec={s.table} onChange={table => setSection(idx, { table })} />}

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
                        <span className="text-xs text-gray-400">배점(선택, 채점을 켠 배정에서 사용)</span>
                        <input
                          type="number"
                          className={`${inputClass} w-20`}
                          value={s.maxScore ?? ''}
                          onChange={e => setSection(idx, { maxScore: e.target.value })}
                          placeholder="예: 10"
                        />
                      </div>
                    </div>}
                    {isAutoSection(s) && (
                      <div className="flex w-fit items-center gap-1.5">
                        <span className="text-xs text-gray-400">배점(선택, {s.type === 'dataset' ? '모둠 데이터 입력을' : '실험 결과를'} 채점할 때)</span>
                        <input
                          type="number"
                          className={inputClass}
                          style={{ width: '5rem' }}
                          value={s.maxScore ?? ''}
                          onChange={e => setSection(idx, { maxScore: e.target.value })}
                          placeholder="예: 5"
                        />
                      </div>
                    )}
                    {rubrics && Number(s.maxScore) > 0 && (
                      <RubricField value={rubrics[s.id]} max={Number(s.maxScore)} label={s.heading || s.groupLabel || '응답'} onChange={r => onRubric(s.id, r)} />
                    )}
                  </div>
                ))}

                <button onClick={() => addToGroup(g.key)} className="w-full rounded-xl border border-dashed border-indigo-200 py-2 text-xs font-medium text-indigo-500 hover:bg-white hover:text-indigo-700">
                  + 이 그룹에 응답 추가
                </button>
              </div>
            ))}
          </div>
          <button onClick={addGroup} className="mt-3 text-xs text-indigo-600 hover:text-indigo-800 font-medium">+ 새 그룹 추가</button>
          {/* 섹션을 스크롤하는 동안 화면 아래에 붙어 있는 배점 합계 */}
          <div className="pointer-events-none sticky bottom-4 z-10 mt-3 flex justify-end">
            <span className={`pointer-events-auto rounded-full px-4 py-2 text-sm font-bold tabular-nums shadow-lg ${totalScore > 0 ? 'bg-indigo-700 text-white' : 'border border-gray-200 bg-white text-gray-400'}`}>
              {totalScore > 0 ? `총 배점 ${totalScore}점 · 배점 넣은 칸 ${scoredCount}개` : '배점 없음'}
            </span>
          </div>
        </div>
    </div>
  )
}

/**
 * 표 입력 응답의 행·열 제목 편집 — 한 줄에 하나씩. 행 제목을 비우면 학생 표에 제목 열 없이 빈 행만 생긴다.
 * 편집 중에는 줄을 그대로 두고(빈 줄 포함) 저장할 때 normalizeTableSpec으로 다듬는다.
 */
function TableSpecEditor({ spec, onChange }) {
  const s = spec || {}
  const set = patch => onChange({ ...s, ...patch })
  const preview = normalizeTableSpec(s)
  const box = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none resize-none'
  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="text-xs text-gray-500">
          열 제목 (한 줄에 하나)
          <textarea className={`${box} mt-1`} rows={4} value={listToLines(s.columns)} onChange={e => set({ columns: linesToList(e.target.value) })} placeholder={['측정 진동수(Hz)', '파장(m)', '계산한 음속(m/s)'].join('\n')} />
        </label>
        <label className="text-xs text-gray-500">
          행 제목 (한 줄에 하나 · 비우면 빈 행)
          <textarea className={`${box} mt-1`} rows={4} value={listToLines(s.rows)} onChange={e => set({ rows: linesToList(e.target.value) })} placeholder={['기본 진동', '2차', '3차', '평균'].join('\n')} />
        </label>
        <label className="text-xs text-gray-500">
          왼쪽 위 칸 (선택)
          <input className={`${box} mt-1`} value={s.corner || ''} onChange={e => set({ corner: e.target.value })} placeholder="정상파 모드" />
          <span className="mt-2 block text-[11px] text-gray-400">학생은 칸에 숫자·글을 입력하고, 스프레드시트에서 여러 칸을 복사해 붙여넣을 수도 있어요.</span>
        </label>
      </div>
      <p className="mt-2 text-[11px] font-semibold text-gray-400">학생 화면 미리보기 — {preview.rows.length}행 × {preview.columns.length}열</p>
      <div className="mt-1 overflow-x-auto">
        <table className="text-xs">
          <tbody>
            <tr>
              {(preview.rows.some(Boolean) || preview.corner) && <td className="border border-gray-200 bg-slate-100 px-2 py-1 font-semibold">{preview.corner}</td>}
              {preview.columns.map((c, i) => <td key={i} className="border border-gray-200 bg-slate-100 px-2 py-1 font-semibold">{c}</td>)}
            </tr>
            {preview.rows.map((r, i) => (
              <tr key={i}>
                {(preview.rows.some(Boolean) || preview.corner) && <td className="border border-gray-200 bg-slate-50 px-2 py-1 font-semibold">{r}</td>}
                {preview.columns.map((_, j) => <td key={j} className="h-6 min-w-[70px] border border-gray-200 bg-white" />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

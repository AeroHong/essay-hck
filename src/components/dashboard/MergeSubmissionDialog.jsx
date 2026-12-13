import React, { useMemo, useState } from 'react'
import { mergeSubmissionInto } from '../../services/essay.js'
import { buildMerge, defaultPick, mergeUnits, unitAnswer } from '../../utils/mergeSubmissions.js'
import { gradableSections } from '../../utils/grading.js'
import { splitStudentIdentity } from '../../utils/studentIdentity.js'

const statusText = s => (s.status === 'submitted' ? '제출완료' : '작성중')
const nameOf = s => splitStudentIdentity(s.studentName || '').name || s.studentName || ''

/**
 * 개인 계정 답안을 같은 학생의 학교 계정(명단에 있는 계정) 답안과 합치기.
 * 1) 학교 계정 고르기(이름이 같은 학생을 위에) 2) 문항마다 어느 계정의 답을 쓸지 고르기.
 * @param {{personal: object, candidates: Array<object>, template: object|null, usesSections: boolean, onClose: () => void}} props
 *   candidates는 명단에 있는(학교 계정) 제출물
 */
export default function MergeSubmissionDialog({ personal, candidates, template, usesSections, onClose }) {
  const sorted = useMemo(() => {
    const me = nameOf(personal)
    return [...candidates].sort((a, b) => Number(nameOf(b) === me) - Number(nameOf(a) === me) || (a.studentName || '').localeCompare(b.studentName || '', 'ko', { numeric: true }))
  }, [candidates, personal])
  const [school, setSchool] = useState(() => (sorted[0] && nameOf(sorted[0]) === nameOf(personal) ? sorted[0] : null))
  const units = useMemo(() => mergeUnits(template, usesSections), [template, usesSections])
  const [picks, setPicks] = useState({})
  const [saving, setSaving] = useState(false)
  const pickOf = id => picks[id] || (school ? defaultPick(school, personal, id) : 'school')
  const allPicks = Object.fromEntries(units.map(u => [u.id, pickOf(u.id)]))
  const changing = units.filter(u => allPicks[u.id] === 'personal').length

  async function merge() {
    const { set } = buildMerge({
      units, picks: allPicks, school, personal,
      scoreSectionIds: gradableSections(template).map(s => s.id), now: new Date().toISOString()
    })
    const lostScores = units.filter(u => allPicks[u.id] === 'personal' && school.sections?.[u.id]?.score != null).length
    const msg = [
      `${personal.studentEmail || '개인 계정'}의 답 ${changing}개를 ${school.studentEmail || '학교 계정'}으로 옮길까요?`,
      '',
      '개인 계정 답안은 지우지 않고 "제외한 학생"으로 옮기며, 거기서 합치기를 되돌릴 수 있습니다.',
      lostScores ? `학교 계정에서 이미 채점한 ${lostScores}개 문항은 답이 바뀌어 점수가 지워집니다.` : '',
      school.status !== 'submitted' ? '학교 계정으로 아직 쓰는 중이면 학생 화면이 합친 답을 덮어쓸 수 있습니다. 학생이 창을 닫은 뒤에 합쳐 주세요.' : ''
    ].filter((line, i) => line || i === 1).join('\n')
    if (!window.confirm(msg)) return
    setSaving(true)
    try {
      await mergeSubmissionInto(school.id, personal.id, set)
      onClose()
    } catch (err) {
      console.error('답안 합치기 실패:', err)
      alert('합치지 못했습니다. 다시 시도해 주세요.')
      setSaving(false)
    }
  }

  const cell = (sub, id, side) => {
    const a = unitAnswer(sub, id)
    const on = allPicks[id] === side
    return (
      <button
        type="button"
        onClick={() => setPicks(p => ({ ...p, [id]: side }))}
        aria-pressed={on}
        className={`flex h-full w-full flex-col rounded-lg border px-2.5 py-2 text-left text-xs ${on ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500' : 'border-gray-200 bg-white hover:bg-gray-50'}`}
      >
        <span className={`mb-1 font-semibold ${on ? 'text-indigo-700' : 'text-gray-400'}`}>{on ? '● 이 답 사용' : '○'} · {a.length}자{a.inked ? ' · 그림' : ''}</span>
        <span className="line-clamp-3 text-gray-700">{a.plain || <span className="text-gray-300">(빈칸)</span>}</span>
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4" onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose() }}>
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl bg-white p-5 shadow-2xl" role="dialog" aria-modal="true">
        <p className="text-sm font-bold text-gray-900">학교 계정으로 답안 합치기</p>
        <p className="mt-0.5 text-xs text-gray-500">
          개인 계정: <b>{personal.studentName || '(이름 없음)'}</b> · {personal.studentEmail || '(이메일 없음)'} · {statusText(personal)}
        </p>

        {!school ? (
          <>
            <p className="mt-3 text-xs text-gray-500">같은 학생의 <b>학교 계정</b> 답안을 고르세요. 명단에 있는 계정만 보입니다.</p>
            <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto">
              {sorted.length === 0 && <p className="py-6 text-center text-sm text-gray-400">명단에 있는 계정의 답안이 없습니다. 학교 계정으로 쓴 적이 없다면 미참여 학생의 "연결"을 쓰세요.</p>}
              {sorted.map(s => (
                <button key={s.id} onClick={() => setSchool(s)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2 text-left hover:border-indigo-300 hover:bg-indigo-50">
                  <span>
                    <span className="block text-sm font-medium text-gray-800">{s.studentName || '(이름 없음)'}{nameOf(s) === nameOf(personal) && <span className="ml-1.5 rounded bg-emerald-100 px-1 text-[11px] text-emerald-700">이름 같음</span>}</span>
                    <span className="block break-all text-[11px] text-gray-400">{s.studentEmail}</span>
                  </span>
                  <span className="shrink-0 text-xs text-gray-500">{statusText(s)} · {s.charCount || 0}자</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            {school.mergeBackup ? (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">이 학교 계정에는 이미 다른 계정을 합쳤습니다. "제외한 학생"에서 먼저 되돌린 뒤 다시 합쳐 주세요.</p>
            ) : (
              <p className="mt-3 text-xs text-gray-500">문항마다 쓸 답을 누르세요. 한쪽만 썼으면 쓴 쪽, 둘 다 썼으면 더 긴 쪽을 먼저 골라 두었습니다.</p>
            )}
            <div className="mt-2 grid grid-cols-[minmax(0,7rem)_1fr_1fr] gap-x-2 gap-y-1.5 text-xs font-semibold text-gray-500">
              <span />
              <span>🏫 학교 계정 · {statusText(school)}<span className="block break-all font-normal text-gray-400">{school.studentEmail}</span></span>
              <span>👤 개인 계정 · {statusText(personal)}<span className="block break-all font-normal text-gray-400">{personal.studentEmail}</span></span>
            </div>
            <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto">
              <div className="grid grid-cols-[minmax(0,7rem)_1fr_1fr] gap-x-2 gap-y-1.5">
                {units.map(u => (
                  <React.Fragment key={u.id}>
                    <span className="pt-2 text-xs font-medium text-gray-700">{u.label}</span>
                    {cell(school, u.id, 'school')}
                    {cell(personal, u.id, 'personal')}
                  </React.Fragment>
                ))}
              </div>
            </div>
            <p className="mt-2 text-[11px] text-gray-400">실험 결과·공동 데이터·작성 과정 기록은 옮기지 않습니다(각 계정에 그대로 남음).</p>
          </>
        )}

        <div className="mt-3 flex items-center justify-end gap-2">
          {school && <button onClick={() => { setSchool(null); setPicks({}) }} disabled={saving} className="mr-auto px-3 py-2 text-sm text-gray-500">← 다른 학교 계정</button>}
          <button onClick={onClose} disabled={saving} className="px-3 py-2 text-sm text-gray-500">닫기</button>
          {school && (
            <button onClick={merge} disabled={saving || Boolean(school.mergeBackup)} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">
              {saving ? '합치는 중...' : changing ? `학교 계정으로 합치기 (${changing}개 옮김)` : '학교 계정으로 합치기 (옮길 답 없음)'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

import React, { useEffect, useState } from 'react'
import { useAuth } from '../../App.jsx'
import DesignEditor from './DesignEditor.jsx'
import { DESIGN_PRESETS, cloneDesign, validateDesign } from '../../utils/dataCollection.js'
import { designToEditor, editorToDesign } from '../../utils/designRows.js'
import { listMyDesigns, saveDesign, updateDesign, deleteDesign } from '../../services/dataDesigns.js'

/**
 * 공동 데이터 설계 시트(배정 화면) — 설계 편집기 + 불러오기(내 실험 설계·예시) + 내 실험 설계로 저장.
 * 불러온 내 설계(libId)가 있으면 그 설계에 덮어쓰거나 새 설계로 저장할 수 있다. 배정에는 설계가 복사돼 들어가므로
 * 내 설계를 나중에 고쳐도 이미 만든 배정은 바뀌지 않는다.
 */
export default function DesignSheet({ design, onChange, onClose, locked = false }) {
  const { user } = useAuth()
  const [library, setLibrary] = useState(null)
  const [libId, setLibId] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    if (!user) return
    listMyDesigns(user.uid).then(setLibrary).catch(err => {
      console.error('내 실험 설계 목록 실패:', err)
      setLibrary([])
    })
  }, [user])

  const libItem = library?.find(d => d.id === libId) || null

  function handlePick(value) {
    if (!value) return
    const hasContent = design.rows.some(r => r.symbol || r.label)
    if (value.startsWith('preset:')) {
      const key = value.slice(7)
      if (hasContent && !window.confirm(`'${DESIGN_PRESETS[key].label}' 예시로 바꿀까요? 지금 적은 설계는 사라집니다.`)) return
      onChange(designToEditor(cloneDesign(DESIGN_PRESETS[key].design)))
      setLibId('')
    } else {
      const item = library.find(d => d.id === value)
      if (!item) return
      if (hasContent && !window.confirm(`내 설계 '${item.title}'로 바꿀까요? 지금 적은 설계는 사라집니다.`)) return
      onChange(designToEditor(cloneDesign(item.design)))
      setLibId(item.id)
    }
    setNotice(null)
  }

  async function handleSave(asNew) {
    const d = editorToDesign(design)
    const errors = validateDesign(d)
    if (errors.length) { alert(`설계에 고칠 곳이 있어요.\n\n· ${errors.join('\n· ')}`); return }
    if (!asNew && libItem && !window.confirm(`내 설계 '${libItem.title}'을(를) 지금 설계로 덮어쓸까요? (이미 만든 배정은 바뀌지 않아요)`)) return
    setBusy(true)
    try {
      if (!asNew && libItem) {
        await updateDesign(libItem.id, d)
        setLibrary(prev => prev.map(x => (x.id === libItem.id ? { ...x, title: d.title, design: d } : x)))
        setNotice({ tone: 'ok', text: `내 설계 '${d.title || '(이름 없음)'}'에 저장했어요.` })
      } else {
        const id = await saveDesign(d)
        setLibrary(prev => [{ id, title: d.title, design: d }, ...(prev || [])])
        setLibId(id)
        setNotice({ tone: 'ok', text: `내 실험 설계에 '${d.title || '(이름 없음)'}'로 저장했어요. 다른 배정에서 불러올 수 있어요.` })
      }
    } catch (err) {
      console.error('설계 저장 실패:', err)
      setNotice({ tone: 'err', text: '저장하지 못했어요. 다시 시도해 주세요.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!libItem || !window.confirm(`내 설계 '${libItem.title}'을(를) 지울까요? (이미 만든 배정은 바뀌지 않아요)`)) return
    try {
      await deleteDesign(libItem.id)
      setLibrary(prev => prev.filter(x => x.id !== libItem.id))
      setLibId('')
      setNotice({ tone: 'ok', text: '내 설계에서 지웠어요.' })
    } catch (err) {
      console.error('설계 삭제 실패:', err)
      setNotice({ tone: 'err', text: '지우지 못했어요.' })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="flex h-full w-full max-w-6xl flex-col bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <p className="text-lg font-bold text-gray-900">공동 데이터 설계</p>
            <p className="text-xs text-gray-500">어떤 실험이든 같은 틀: 변수마다 역할을 정하면 배정표와 학생 입력 화면이 만들어져요.</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <label className="text-xs font-semibold text-gray-600" htmlFor="design-pick">불러오기</label>
            <select id="design-pick" value="" onChange={e => handlePick(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm">
              <option value="">— 고르기 —</option>
              {library && library.length > 0 && (
                <optgroup label="내 실험 설계">
                  {library.map(d => <option key={d.id} value={d.id}>{d.title || '(이름 없음)'}</option>)}
                </optgroup>
              )}
              <optgroup label="예시">
                {Object.entries(DESIGN_PRESETS).map(([key, p]) => <option key={key} value={`preset:${key}`}>{p.label}</option>)}
              </optgroup>
            </select>
            <button type="button" onClick={onClose} className="ml-1 text-2xl leading-none text-gray-400 hover:text-gray-700" aria-label="닫기">×</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <DesignEditor design={design} onChange={onChange} locked={locked} />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 px-5 py-3">
          {libItem && (
            <span className="text-xs text-gray-500">
              불러온 내 설계: <b className="text-gray-700">{libItem.title || '(이름 없음)'}</b>
              <button type="button" onClick={handleDelete} className="ml-2 text-gray-400 underline hover:text-red-600">내 설계에서 지우기</button>
            </span>
          )}
          {notice && <span className={`text-xs ${notice.tone === 'err' ? 'text-red-600' : 'text-emerald-700'}`}>{notice.text}</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            {libItem ? (
              <>
                <button type="button" onClick={() => handleSave(false)} disabled={busy} className="rounded-xl border border-emerald-500 px-4 py-2.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
                  내 설계에 덮어쓰기
                </button>
                <button type="button" onClick={() => handleSave(true)} disabled={busy} className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40">
                  새 설계로 저장
                </button>
              </>
            ) : (
              <button type="button" onClick={() => handleSave(true)} disabled={busy} className="rounded-xl border border-emerald-500 px-4 py-2.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
                💾 내 실험 설계로 저장
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">
              이 설계로 적용
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

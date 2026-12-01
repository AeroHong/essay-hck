import React, { useMemo, useState } from 'react'
import { textToRows, parseRosterRows, snakeGroups, memberKey } from '../../utils/dataCollection.js'
import { readSpreadsheetFile } from '../../utils/spreadsheetFile.js'

/**
 * 모둠 편성 가져오기 — 엑셀에서 복사해 붙여 넣거나 파일(.xlsx/.csv)을 고른다.
 * 파일에 모둠 열이 있으면 그대로, 점수 열이 있으면 성적 순 뱀 순서, 둘 다 없으면 학번 순으로 차례대로 나눈다.
 * 점수는 이 화면(브라우저)에서 편성 계산에만 쓰고 onSave로는 모둠 번호만 넘긴다.
 */
export default function GroupingImport({ teamCount, hasExisting, onSave, onClose }) {
  const [text, setText] = useState('')
  const [fileRows, setFileRows] = useState(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState('auto')
  const [clsFilter, setClsFilter] = useState('')
  const [saving, setSaving] = useState(false)

  const students = useMemo(() => {
    const rows = fileRows || textToRows(text)
    return parseRosterRows(rows)
  }, [text, fileRows])

  const classValues = useMemo(() => [...new Set(students.map(s => s.cls).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })), [students])
  const picked = clsFilter ? students.filter(s => s.cls === clsFilter) : students
  const hasTeam = picked.some(s => s.team)
  const hasScore = picked.some(s => typeof s.score === 'number')
  const effectiveMode = mode === 'auto' ? (hasTeam ? 'file' : hasScore ? 'score' : 'order') : mode

  const result = useMemo(() => {
    if (!picked.length) return []
    if (effectiveMode === 'file') {
      return picked.map(s => ({ no: s.no, name: s.name, team: s.team && s.team <= teamCount ? s.team : null }))
    }
    if (effectiveMode === 'score') return snakeGroups(picked, teamCount)
    // 학번 순으로 차례대로(점수 없이 뱀 순서와 같은 계산 — 인원이 적은 모둠부터 채움)
    const sorted = [...picked].sort((a, b) => (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true }))
    return snakeGroups(sorted.map(s => ({ ...s, score: null })), teamCount)
  }, [picked, effectiveMode, teamCount])

  const byTeam = useMemo(() => {
    const m = Array.from({ length: teamCount }, () => [])
    const unassigned = []
    for (const s of result) (s.team ? m[s.team - 1] : unassigned).push(s)
    return { teams: m, unassigned }
  }, [result, teamCount])

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      setFileRows(await readSpreadsheetFile(file))
      setFileName(file.name)
      setText('')
    } catch (err) {
      setError(err.message || '파일을 읽지 못했어요.')
    }
  }

  async function handleSave() {
    if (!result.length) return
    if (hasExisting && !window.confirm('지금 모둠 편성을 이 편성으로 바꿀까요? (입력된 측정값은 그대로 남아요)')) return
    const members = {}
    for (const s of result) members[memberKey(s)] = { no: s.no || '', name: s.name || '', team: s.team || null }
    setSaving(true)
    try {
      await onSave(members)
      onClose()
    } catch (err) {
      console.error('모둠 편성 저장 실패:', err)
      setError('저장하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">모둠 편성 가져오기</h2>
          <button onClick={onClose} className="text-2xl leading-none text-gray-400 hover:text-gray-700" aria-label="닫기">×</button>
        </div>

        <p className="mb-2 text-xs text-gray-500">
          엑셀에서 <b>학번·이름·점수</b>(또는 모둠) 열을 머리글과 함께 복사해 붙여 넣거나, 파일을 고르세요.
          점수는 편성 계산에만 쓰고 <b>저장하지 않습니다</b>.
        </p>
        <textarea
          rows={5}
          value={fileRows ? '' : text}
          onChange={e => { setText(e.target.value); setFileRows(null); setFileName('') }}
          placeholder={'학번\t이름\t중간고사\n10101\t김가온\t87\n10102\t이나래\t92'}
          className="w-full resize-y rounded-lg border border-gray-200 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
          disabled={Boolean(fileRows)}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <label className="cursor-pointer rounded-lg border border-gray-200 px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50">
            📂 파일 고르기 (.xlsx · .csv)
            <input type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" onChange={handleFile} />
          </label>
          {fileName && (
            <span className="text-gray-500">
              {fileName} <button onClick={() => { setFileRows(null); setFileName('') }} className="ml-1 text-gray-400 underline">지우기</button>
            </span>
          )}
          {error && <span className="text-red-600">{error}</span>}
        </div>

        {students.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-gray-700">{picked.length}명 읽음</span>
              {classValues.length > 1 && (
                <label className="flex items-center gap-1 text-gray-600">
                  반 열
                  <select value={clsFilter} onChange={e => setClsFilter(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
                    <option value="">전체</option>
                    {classValues.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                  만 가져오기
                </label>
              )}
              <label className="flex items-center gap-1 text-gray-600">
                편성 방법
                <select value={mode} onChange={e => setMode(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
                  <option value="auto">자동 ({hasTeam ? '파일의 모둠대로' : hasScore ? '성적 순 뱀 순서' : '학번 순 차례대로'})</option>
                  {hasTeam && <option value="file">파일의 모둠 번호대로</option>}
                  {hasScore && <option value="score">성적 순 뱀 순서 (1→{teamCount}, {teamCount}→1 …)</option>}
                  <option value="order">학번 순 차례대로</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {byTeam.teams.map((list, i) => (
                <div key={i} className="rounded-lg border border-gray-200 p-2">
                  <p className="mb-1 text-xs font-bold text-indigo-700">{i + 1}모둠 · {list.length}명</p>
                  <ul className="space-y-0.5 text-xs text-gray-700">
                    {list.map(s => <li key={memberKey(s)}>{s.no} {s.name}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            {byTeam.unassigned.length > 0 && (
              <p className="text-xs text-amber-700">모둠 없음({byTeam.unassigned.length}명): {byTeam.unassigned.map(s => s.name || s.no).join(', ')} — 저장한 뒤 화면에서 모둠을 정해 주세요.</p>
            )}
            <p className="text-[11px] text-gray-400">저장한 뒤에도 학생마다 모둠을 바꿀 수 있어요.</p>
          </div>
        )}

        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm text-gray-600 hover:bg-gray-50">취소</button>
          <button
            onClick={handleSave}
            disabled={!result.length || saving}
            className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            {saving ? '저장 중…' : '이 편성으로 저장'}
          </button>
        </div>
      </div>
    </div>
  )
}

import React, { useMemo, useState } from 'react'
import { textToRows, parseRosterRows, snakeGroups, memberKey, regroupMembers, guessGrade, teamScoreStats, balancedGroups } from '../../utils/dataCollection.js'
import { readSpreadsheetFile } from '../../utils/spreadsheetFile.js'

/**
 * 모둠 편성 — 엑셀에서 복사해 붙여 넣거나 파일(.xlsx/.csv)을 고른다.
 * 파일에 모둠 열이 있으면 그대로, 점수 열이 있으면 '상위권 1명씩 + 평균 균형'(무작위 조합 중 모둠 평균이 가장 고른 것,
 * 다시 섞기 가능) — 지그재그도 고를 수 있다 —, 둘 다 없으면 학번 순으로 차례대로 나눈다.
 * 점수는 이 화면(브라우저)에서 편성 계산에만 쓰고 onSave로는 모둠 번호만 넘긴다.
 *
 * 두 가지 방식:
 * - 명단 맞추기(반에 Classroom 명단이 있을 때): 붙여 넣은 표를 지금 명단 학생과 학번·이름으로 맞춰 모둠만 바꾼다.
 *   표 없이 '학번 순 차례대로'도 된다. 명단에 없는 표의 행은 따로 보여 준다.
 * - 명단 만들기(명단이 비었거나 붙여 넣어 만든 반): 표로 명단을 새로 만든다.
 */
export default function GroupingImport({ teamCount, members = {}, onSave, onClose }) {
  const matchMode = Object.values(members).some(m => m.emailHash)
  const [text, setText] = useState('')
  const [fileRows, setFileRows] = useState(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState('auto')
  const [clsFilter, setClsFilter] = useState('')
  const [saving, setSaving] = useState(false)
  // '상위권 1명씩 + 평균 균형'의 무작위 시드 — 다시 섞기 때마다 바꾼다
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9))
  // NEIS '반/번호'를 학번으로 바꿀 학년 — 명단 학번에서 짐작해 채워 둔다
  const [grade, setGrade] = useState(() => guessGrade(members))

  const students = useMemo(() => parseRosterRows(fileRows || textToRows(text), { grade }), [text, fileRows, grade])
  const hasClassNo = students.some(s => s.classNo)
  const classValues = useMemo(() => [...new Set(students.map(s => s.cls).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })), [students])
  const picked = clsFilter ? students.filter(s => s.cls === clsFilter) : students
  const hasTeam = picked.some(s => s.team)
  const hasScore = picked.some(s => typeof s.score === 'number')
  const effectiveMode = mode === 'auto' ? (hasTeam ? 'file' : hasScore ? 'balanced' : 'order') : mode

  // 결과: [{key, no, name, team}] + (명단 맞추기) 맞추지 못한 표의 행
  const { result, unmatchedRows } = useMemo(() => {
    if (matchMode) {
      const r = regroupMembers(members, picked, teamCount, effectiveMode, { seed })
      return {
        result: Object.entries(r.teams).map(([key, team]) => ({ key, no: members[key].no, name: members[key].name, team, score: r.scores[key] ?? null })),
        unmatchedRows: r.unmatchedRows
      }
    }
    if (!picked.length) return { result: [], unmatchedRows: [] }
    let list
    if (effectiveMode === 'file') {
      list = picked.map(s => ({ no: s.no, name: s.name, team: s.team && s.team <= teamCount ? s.team : null }))
    } else if (effectiveMode === 'balanced') {
      list = balancedGroups(picked, teamCount, { seed })
    } else if (effectiveMode === 'score') {
      list = snakeGroups(picked, teamCount)
    } else {
      const sorted = [...picked].sort((a, b) => (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true }))
      list = snakeGroups(sorted.map(s => ({ ...s, score: null })), teamCount)
    }
    // 점수는 미리보기의 모둠 평균에만 쓴다(저장할 때는 빠짐)
    const scoreOf = Object.fromEntries(picked.map(s => [memberKey(s), s.score]))
    return { result: list.map(s => ({ key: memberKey(s), ...s, score: scoreOf[memberKey(s)] ?? null })), unmatchedRows: [] }
  }, [matchMode, members, picked, effectiveMode, teamCount, seed])

  const scoreStats = useMemo(() => teamScoreStats(result, teamCount), [result, teamCount])
  // 상위권(성적 1~모둠 수 등) — '상위권 1명씩' 편성에서 ★로 표시해 모둠마다 한 명씩인지 눈으로 확인하게
  const topKeys = useMemo(() => {
    if (effectiveMode !== 'balanced') return new Set()
    return new Set(result.filter(s => typeof s.score === 'number').sort((a, b) => b.score - a.score).slice(0, teamCount).map(s => s.key))
  }, [result, effectiveMode, teamCount])
  const showAverages = scoreStats.stats.some(t => t.n > 0)

  const byTeam = useMemo(() => {
    const m = Array.from({ length: teamCount }, () => [])
    const unassigned = []
    for (const s of result) (s.team ? m[s.team - 1] : unassigned).push(s)
    m.forEach(t => t.sort((a, b) => (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true })))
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
    const hasExisting = Object.values(members).some(m => m.team)
    if (hasExisting && !window.confirm('지금 모둠 편성을 이 편성으로 바꿀까요? (입력된 측정값은 모둠 칸에 그대로 남아요)')) return
    let next
    if (matchMode) {
      next = { ...members }
      for (const s of result) next[s.key] = { ...next[s.key], team: s.team || null }
    } else {
      next = {}
      for (const s of result) next[s.key] = { no: s.no || '', name: s.name || '', team: s.team || null }
    }
    setSaving(true)
    try {
      await onSave(next)
      onClose()
    } catch (err) {
      console.error('모둠 편성 저장 실패:', err)
      setError('저장하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setSaving(false)
    }
  }

  const memberCount = Object.values(members).filter(m => !m.missing).length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">{matchMode ? '모둠 나누기 (Classroom 명단에 맞추기)' : '모둠 편성 가져오기'}</h2>
          <button onClick={onClose} className="text-2xl leading-none text-gray-400 hover:text-gray-700" aria-label="닫기">×</button>
        </div>

        <p className="mb-2 text-xs text-gray-500">
          {matchMode
            ? <>이 반 명단 {memberCount}명을 나눕니다. 성적으로 나누려면 엑셀에서 <b>학번·이름·점수</b> 열을 머리글과 함께 붙여 넣으세요 — 명단 학생과 학번(없으면 이름)으로 맞춥니다. 비워 두면 <b>학번 순 차례대로</b> 나눠요.</>
            : <>엑셀에서 <b>학번·이름·점수</b>(또는 모둠) 열을 머리글과 함께 복사해 붙여 넣거나, 파일을 고르세요.</>}
          {' '}점수는 편성 계산에만 쓰고 <b>저장하지 않습니다</b>.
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

        {result.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-gray-700">{matchMode ? `명단 ${result.length}명` : `${picked.length}명 읽음`}</span>
              {classValues.length > 1 && (
                <label className="flex items-center gap-1 text-gray-600">
                  반 열
                  <select value={clsFilter} onChange={e => setClsFilter(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
                    <option value="">전체</option>
                    {classValues.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                  만 쓰기
                </label>
              )}
              {hasClassNo && (
                <label className="flex items-center gap-1 text-gray-600" title="NEIS의 반/번호(예: 1/16)를 학번(예: 20116)으로 바꿉니다. 비우면 이름으로 맞춰요.">
                  학년
                  <select value={grade} onChange={e => setGrade(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
                    <option value="">모름(이름으로 맞추기)</option>
                    {['1', '2', '3'].map(g => <option key={g} value={g}>{g}학년</option>)}
                  </select>
                  <span className="text-gray-400">반/번호 → 학번</span>
                </label>
              )}
              <label className="flex items-center gap-1 text-gray-600">
                편성 방법
                <select value={mode} onChange={e => setMode(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1">
                  <option value="auto">자동 ({hasTeam ? '파일의 모둠대로' : hasScore ? '상위권 1명씩 + 평균 균형' : '학번 순 차례대로'})</option>
                  {hasTeam && <option value="file">파일의 모둠 번호대로</option>}
                  {hasScore && <option value="balanced">상위권 1명씩 + 평균 균형 (무작위 조합 중 가장 고르게)</option>}
                  {hasScore && <option value="score">성적 고르게 섞기 (지그재그: 1→{teamCount}모둠, {teamCount}→1모둠 …)</option>}
                  <option value="order">학번 순 차례대로</option>
                </select>
              </label>
            </div>

            {effectiveMode === 'balanced' && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
                <span>★ 성적 1~{teamCount}등이 모둠마다 한 명씩 들어가고, 나머지는 모둠 평균이 가장 고르게 되는 조합을 찾았어요.</span>
                <button type="button" onClick={() => setSeed(Math.floor(Math.random() * 1e9))} className="ml-auto rounded-lg border border-indigo-300 bg-white px-2.5 py-1 font-bold text-indigo-700 hover:bg-indigo-100">
                  🎲 다른 조합으로 다시 섞기
                </button>
              </div>
            )}
            {showAverages && scoreStats.spread !== null && (
              <p className="text-xs text-gray-600">
                모둠 평균 차이(가장 높은 모둠 − 가장 낮은 모둠): <b>{scoreStats.spread.toFixed(1)}점</b>
                <span className="text-gray-400"> · 점수는 이 화면에서만 보이고 저장하지 않아요</span>
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {byTeam.teams.map((list, i) => (
                <div key={i} className="rounded-lg border border-gray-200 p-2">
                  <p className="mb-1 flex items-baseline justify-between text-xs font-bold text-indigo-700">
                    <span>{i + 1}모둠 · {list.length}명</span>
                    {showAverages && scoreStats.stats[i].avg !== null && (
                      <span className="font-normal text-gray-500" title={`점수 있는 ${scoreStats.stats[i].n}명의 평균`}>평균 {scoreStats.stats[i].avg.toFixed(1)}</span>
                    )}
                  </p>
                  <ul className="space-y-0.5 text-xs text-gray-700">
                    {list.map(s => (
                      <li key={s.key} className={topKeys.has(s.key) ? 'font-semibold text-indigo-800' : ''}>
                        {topKeys.has(s.key) && <span className="mr-0.5 text-amber-500" title={`성적 상위 ${teamCount}명`}>★</span>}
                        {s.no || s.classNo} {s.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {byTeam.unassigned.length > 0 && (
              <p className="text-xs text-amber-700">모둠 없음({byTeam.unassigned.length}명): {byTeam.unassigned.map(s => s.name || s.no).join(', ')} — 저장한 뒤 화면에서 모둠을 정해 주세요.</p>
            )}
            {unmatchedRows.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                명단에서 찾지 못한 표의 행 {unmatchedRows.length}개(이 반이 아니거나 이름·학번이 달라요): {unmatchedRows.slice(0, 12).map(r => `${r.no || r.classNo} ${r.name}`.trim()).join(', ')}{unmatchedRows.length > 12 ? ' …' : ''}
              </p>
            )}
            <p className="text-[11px] text-gray-400">저장한 뒤에도 학생마다 모둠을 바꾸거나 끌어서 옮길 수 있어요.</p>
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

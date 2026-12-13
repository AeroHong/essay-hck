import React, { useEffect, useMemo, useRef, useState } from 'react'
import { answerToken, buildPrompt, dataTableText, htmlToAiText, parseReply, promptFileName, redactIdentity } from '../../utils/aiGrading.js'
import { isBlankAnswer, normalizeRubric, RUBRIC_MODES } from '../../utils/grading.js'
import { groupMap } from '../../utils/questionTree.js'
import { buildExportTable, planRows } from '../../utils/dataCollection.js'
import { subscribeRows } from '../../services/dataSets.js'
import { fitSummaryLines } from '../experiment/charts.js'

const boxClass = 'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'
const primaryBtn = 'rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40'
const secondaryBtn = 'rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-40'
const warnClass = 'rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800'
// 한 번에 보낼 학생 수. 너무 많으면 AI가 뒤쪽을 빠뜨리거나 대충 볼 수 있어 나눠 보낼 수 있게 한다(0 = 전체).
const PART_SIZES = [0, 30, 15, 10]

const labelSafe = text => String(text).replace(/[/\\?%*:|"<>#\s]+/g, '-')

/** 실험 결과의 숫자 — 그림만으로 읽기 어려운 값을 글로도 준다 */
function experimentText(result) {
  if (result.tool === 'sound-lab') {
    const peaks = [...(result.peaks || [])].sort((a, b) => a.f - b.f)
    return peaks.length
      ? `공명 진동수 후보(Hz): ${peaks.map(p => `${Number(p.f).toFixed(1)}${p.n != null ? `(n=${p.n})` : ''}`).join(', ')}`
      : '고른 공명 진동수 후보 없음'
  }
  const lines = [`측정점 ${(result.points || []).length}개`]
  if (result.motionLabel) lines.push(`운동: ${result.motionLabel}`)
  return [...lines, ...fitSummaryLines(result.fit, result.unit || 'px')].join('\n')
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/**
 * 내 AI로 채점 제안 받기 — 여러 문항의 답안을 문항별로 묶은 파일을 평소 쓰는 AI에 첨부하고, 받은 답을 붙여 넣는다.
 * AI가 빠뜨린 답안은 제안이 없는 채로 남으므로, 남은 것만 다시 보내면 된다.
 * @param {{title:string, template:object, sections:Array<object>, rubrics:object, notesLocked:boolean, entries:Array<object>, allNames:string[],
 *   isWaiting:(entry:object, sectionId:string)=>boolean, onSaveNote:(sectionId:string, note:string)=>Promise<boolean>,
 *   onImport:(suggestions:object)=>void, onClose:()=>void, design?:object|null, placements?:object, experimentOf?:(uid:string)=>object|null}} props
 *   showNames면 학생 고르기에 이름도, currentSubId는 채점 화면에서 보고 있던 학생(학생 고르기 맨 위)
 *   design·placements는 공동 데이터 설계와 학생 uid → {set, team}, experimentOf는 그 학생의 실험 결과(개인 또는 모둠)
 *   notesLocked는 기준을 못 불러와 저장하면 덮어쓸 수 있을 때, entries는 채점 목록에 보이는 학생, isWaiting은 점수도 제안도 아직 없는 답안인지
 */
export default function AiGradingDialog({ title, template, sections, rubrics, notesLocked, entries, allNames, isWaiting, onSaveNote, onImport, onClose, design = null, placements = {}, experimentOf = () => null, showNames = false, currentSubId = '' }) {
  const dialogRef = useRef(null)
  const promptRef = useRef(null)
  const [excluded, setExcluded] = useState(() => new Set())
  const [onlyWaiting, setOnlyWaiting] = useState(true)
  const [oneStudent, setOneStudent] = useState('') // 학생 한 명만 보낼 때 그 제출물 id — 이미 채점한 답안도 보낸다
  const [partSize, setPartSize] = useState(30)
  const [part, setPart] = useState(0)
  const [notes, setNotes] = useState(() => Object.fromEntries(sections.map(s => [s.id, normalizeRubric(rubrics[s.id]).aiNote])))
  const [reply, setReply] = useState('')
  const [message, setMessage] = useState('')
  const [failedImages, setFailedImages] = useState([])
  const [result, setResult] = useState(null)
  const [withMaterials, setWithMaterials] = useState(true)
  const [rowsBySet, setRowsBySet] = useState({}) // 공동 데이터 반 id → 측정 행

  // 학생마다 분석한 자료: 공동 데이터의 반·모둠과 실험 결과(모둠 결과면 모둠 이름으로, 개인 결과면 학생 번호로)
  const sourceOf = useMemo(() => {
    const map = {}
    for (const e of entries) {
      const place = design ? placements[e.sub.studentUid] : null
      const exp = experimentOf(e.sub.studentUid)
      const expLabel = exp && labelSafe(exp.setId ? `실험결과-${exp.setLabel || place?.set.label || '반'}-${exp.team}모둠` : `실험결과-${e.code}`)
      if (place || exp) map[e.sub.id] = { place, exp, expLabel }
    }
    return map
  }, [entries, design, placements, experimentOf])
  const setIds = useMemo(() => [...new Set(Object.values(sourceOf).map(s => s.place?.set.id).filter(Boolean))], [sourceOf])
  useEffect(() => {
    const unsubs = setIds.map(id => subscribeRows(id, rows => setRowsBySet(prev => ({ ...prev, [id]: rows || {} }))))
    return () => unsubs.forEach(u => u())
  }, [setIds.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { dialogRef.current?.showModal() }, [])

  function sourceText(m) {
    if (!m) return ''
    return [m.place && `공동 데이터 ${m.place.set.label} ${m.place.team}모둠`, m.exp && m.expLabel].filter(Boolean).join(' · ')
  }

  // 문항 본문과 그림. 같은 그림(하위 문항이 함께 쓰는 공통 자료)은 이름 하나로 한 번만 첨부한다.
  const { guide, questions, images } = useMemo(() => {
    const found = new Map()
    const labeler = prefix => {
      let n = 0
      return src => {
        if (!found.has(src)) found.set(src, `${prefix}-${++n}`)
        return found.get(src)
      }
    }
    const guideText = template.descriptionHtml ? htmlToAiText(template.descriptionHtml, labeler('공통그림')).text : (template.description || '').trim()
    const labelOf = labeler('문항그림')
    const groups = groupMap(template)
    const list = sections.map(section => {
      const before = { common: htmlToAiText(groups.get(section.groupId)?.promptHtml, labelOf), body: htmlToAiText(section.promptHtml, labelOf) }
      return {
        section,
        label: section.heading || section.groupLabel || '문항',
        max: Number(section.maxScore),
        commonText: before.common.text,
        questionText: [before.body.text, section.guidance].filter(Boolean).join('\n')
      }
    })
    return { guide: guideText, questions: list, images: [...found].map(([src, label]) => ({ src, label })) }
  }, [template, sections])

  const targets = useMemo(() => questions.flatMap(q => entries.map(e => {
    const token = answerToken(e.sub.id, q.section.id)
    const answer = e.sub.sections?.[q.section.id]
    const { text, hasImage } = htmlToAiText(isBlankAnswer(q.section, answer) ? '' : answer.text)
    return {
      entry: e, subId: e.sub.id, sectionId: q.section.id, label: q.label, token, code: `${e.code}-${token}`,
      rubric: normalizeRubric(rubrics[q.section.id]), max: q.max, hasImage, text: redactIdentity(text, e, allNames),
      material: sourceOf[e.sub.id] || null
    }
  })), [questions, entries, rubrics, allNames, sourceOf])

  const waiting = targets.filter(t => t.text && isWaiting(t.entry, t.sectionId))
  const candidates = oneStudent ? targets.filter(t => t.text && t.subId === oneStudent) : onlyWaiting ? waiting : targets.filter(t => t.text)
  const pool = candidates.filter(t => !excluded.has(t.sectionId))
  // 학생 단위로 나눠야 한 학생의 문항들이 같은 파일에 들어간다
  const students = [...new Set(pool.map(t => t.subId))]
  const size = partSize || Math.max(1, students.length)
  const partCount = Math.max(1, Math.ceil(students.length / size))
  const partIndex = Math.min(part, partCount - 1)
  const partStudents = new Set(students.slice(partIndex * size, (partIndex + 1) * size))
  const chosen = pool.filter(t => partStudents.has(t.subId))
  const asked = questions
    .map(q => ({
      ...q, rubric: normalizeRubric(rubrics[q.section.id]), note: notes[q.section.id] || '',
      answers: chosen.filter(t => t.sectionId === q.section.id).map(t => ({ ...t, source: withMaterials ? sourceText(t.material) : '' }))
    }))
    .filter(q => q.answers.length)
  // 이번 파일에 든 학생들의 자료만 — 반마다 공동 데이터 표 하나, 실험 결과는 모둠(또는 학생)마다 하나
  const materials = []
  const expImages = []
  if (withMaterials) {
    const picked = [...new Map(chosen.filter(t => t.material).map(t => [t.subId, t.material])).values()]
    const sets = [...new Map(picked.filter(m => m.place).map(m => [m.place.set.id, m.place.set])).values()]
    for (const set of sets) {
      const rows = rowsBySet[set.id]
      const text = rows ? dataTableText(buildExportTable(design, planRows(design), rows), Object.fromEntries([...(design.measures || []), ...(design.derived || [])].filter(v => v.decimals != null).map(v => [v.symbol, v.decimals]))) : '(불러오는 중)'
      materials.push({ title: `공동 데이터 ${set.label}`, text: [design.title && `실험: ${design.title}`, design.question && `탐구 질문: ${design.question}`, text].filter(Boolean).join('\n') })
    }
    for (const m of new Map(picked.filter(m => m.exp).map(m => [m.expLabel, m])).values()) {
      materials.push({ title: m.expLabel, text: [m.exp.pngUrl ? `[그림: ${m.expLabel}]` : '(그림 없음)', experimentText(m.exp)].join('\n') })
      if (m.exp.pngUrl) expImages.push({ src: m.exp.pngUrl, label: m.expLabel })
    }
  }
  const prompt = asked.length ? buildPrompt(asked, guide, materials) : ''
  const usedImages = [...images, ...expImages].filter(img => prompt.includes(`[그림: ${img.label}]`))
  const hasMaterials = Object.keys(sourceOf).length > 0
  const answerImages = chosen.filter(t => t.hasImage).length

  const request = `첨부한 채점요청 파일을 처음부터 끝까지 읽고, 파일에 적힌 지시대로 답안 ${chosen.length}개를 모두 채점해 주세요.${usedImages.length ? ' 함께 첨부한 그림도 참고하세요.' : ''}`
  const toggleSection = id => {
    setExcluded(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next })
    setPart(0)
  }
  const saveNote = id => {
    const note = (notes[id] || '').trim()
    if (note !== normalizeRubric(rubrics[id]).aiNote) onSaveNote(id, note)
  }

  async function copyText(text, done) {
    try {
      await navigator.clipboard.writeText(text)
      setMessage(done)
      return true
    } catch {
      return false
    }
  }
  async function downloadPrompt() {
    saveBlob(new Blob([prompt], { type: 'text/plain;charset=utf-8' }), promptFileName(title, asked.map(q => q.label), partCount > 1 ? partIndex + 1 : 0))
    const copied = await copyText(request, '파일을 받았습니다. AI에 첨부하고, 대화창에서 Ctrl+V를 누르면 부탁하는 말이 들어갑니다.')
    if (!copied) setMessage('파일을 받았습니다. AI에 첨부하고 "파일에 적힌 지시대로 채점해 줘"라고 보내세요.')
  }
  async function copyPrompt() {
    if (await copyText(prompt, '복사했습니다. AI 대화창에 붙여 넣으세요.')) return
    promptRef.current?.closest('details')?.setAttribute('open', '')
    promptRef.current?.select()
    setMessage('자동 복사가 막혀 내용을 선택해 두었습니다. Ctrl+C를 누르세요.')
  }
  async function downloadImages() {
    // 화면에 <img>로 먼저 뜬 응답이 캐시에 남아 있으면 다른 출처 읽기가 막힐 수 있어 새로 받는다.
    // 저장소(Storage 버킷)의 CORS 설정에 이 사이트 주소가 있어야 읽힌다 — storage.cors.json
    const failed = []
    for (const img of usedImages) {
      try {
        const res = await fetch(img.src, { cache: 'reload' })
        if (!res.ok) throw new Error(String(res.status))
        const blob = await res.blob()
        const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\W.*$/, '')
        saveBlob(blob, `${img.label}.${ext}`)
        await new Promise(resolve => setTimeout(resolve, 300))
      } catch (err) {
        console.error('문항 그림 내려받기 실패:', err)
        failed.push(img)
      }
    }
    setFailedImages(failed)
    setMessage(failed.length ? `그림 ${failed.length}장을 자동으로 받지 못했습니다. 아래에서 열어 저장해 주세요.` : '그림을 받았습니다. 답안 파일과 함께 첨부하세요.')
  }

  function importReply() {
    const parsed = parseReply(reply, targets)
    if (parsed.count) {
      onImport(parsed.suggestions)
      setPart(0)
      setMessage('')
    }
    // 한 학생만 보냈으면 그 학생 답만 보고 닫는다
    const left = (oneStudent ? candidates : waiting).filter(t => !parsed.suggestions[t.sectionId]?.[t.subId])
    if (parsed.count && !left.length && !parsed.problems.length && !parsed.unknown) {
      dialogRef.current?.close()
      return
    }
    if (parsed.count) setReply('')
    setResult(parsed)
  }

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="ai-grading-title" className="m-auto max-h-[90vh] w-[min(760px,calc(100vw-32px))] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 text-gray-800 shadow-xl backdrop:bg-slate-900/50">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="ai-grading-title" className="text-base font-extrabold text-slate-900">내 AI로 채점 제안 받기</h2>
          <p className="text-xs text-gray-500">결과는 연필 표시로만 들어오고, 선생님이 확정해야 점수가 됩니다.</p>
        </div>
        <button type="button" onClick={() => dialogRef.current?.close()} className="px-2 text-gray-400 hover:text-gray-700" aria-label="닫기">✕</button>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-bold text-gray-700">① 답안 파일을 받아 AI에 첨부하기</h3>
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
          {questions.map(q => {
            const id = q.section.id
            const rubric = normalizeRubric(rubrics[id])
            const count = candidates.filter(t => t.sectionId === id).length
            const blanks = targets.filter(t => t.sectionId === id && !t.text && (!oneStudent || t.subId === oneStudent)).map(t => t.entry.code)
            const vague = rubric.mode === 'num' || (rubric.mode !== 'ox' && !rubric[rubric.mode].length)
            return (
              <li key={id} className="grid gap-x-3 gap-y-1.5 px-3 py-2 sm:grid-cols-[200px_1fr] sm:items-center">
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                  <input type="checkbox" checked={!excluded.has(id)} onChange={() => toggleSection(id)} />
                  <span className="truncate">{q.label}</span>
                  <span className="whitespace-nowrap text-xs font-normal text-gray-400">{count}명</span>
                </label>
                <div>
                  <textarea
                    rows={2}
                    readOnly={notesLocked}
                    value={notes[id] || ''}
                    onChange={e => setNotes(prev => ({ ...prev, [id]: e.target.value }))}
                    onBlur={() => saveNote(id)}
                    placeholder="모범답안·추가 안내 (선택, 학생에게 안 보임)"
                    aria-label={`${q.label} 모범답안·추가 안내`}
                    className="w-full rounded-lg border border-gray-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                  {vague && !notes[id]?.trim() && !excluded.has(id) && (
                    <p className="mt-1 text-xs text-amber-700">채점 기준이 없어 AI가 마음대로 판단할 수 있습니다. 기준이나 모범답안을 적어 주세요.</p>
                  )}
                  {!vague && <p className="mt-1 text-xs text-gray-400">채점 방식: {RUBRIC_MODES[rubric.mode].label}</p>}
                  {blanks.length > 0 && <p className="mt-1 text-xs text-gray-500">답 없음 {blanks.length}명은 보내지 않습니다: {blanks.join(', ')}</p>}
                </div>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
          {hasMaterials && (
            <label className="flex items-center gap-1.5" title="학생(모둠)마다 분석한 공동 데이터 표와 실험 결과를 함께 보내, 답안의 수치가 자기 자료와 맞는지 보게 합니다">
              <input type="checkbox" checked={withMaterials} onChange={e => setWithMaterials(e.target.checked)} />
              공동 데이터·실험 결과 함께 보내기
            </label>
          )}
          <label className="flex items-center gap-1.5">
            학생
            <select value={oneStudent} onChange={e => { setOneStudent(e.target.value); setPart(0); setMessage('') }} className="max-w-[12rem] rounded-lg border border-gray-200 bg-white px-2 py-1" aria-label="보낼 학생">
              <option value="">모든 학생</option>
              {[...entries].sort((a, b) => Number(b.sub.id === currentSubId) - Number(a.sub.id === currentSubId)).map(e => (
                <option key={e.sub.id} value={e.sub.id}>{e.code}{showNames && e.name ? ` ${e.name}` : ''}{e.sub.id === currentSubId ? ' (보고 있는 학생)' : ''}</option>
              ))}
            </select>
          </label>
          {!oneStudent && <>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={onlyWaiting} onChange={e => { setOnlyWaiting(e.target.checked); setPart(0) }} />
            점수도 제안도 없는 답안만
          </label>
          <label className="flex items-center gap-1.5">
            한 번에
            <select value={partSize} onChange={e => { setPartSize(Number(e.target.value)); setPart(0) }} className="rounded-lg border border-gray-200 bg-white px-2 py-1">
              {PART_SIZES.map(n => <option key={n} value={n}>{n ? `${n}명씩` : '전체'}</option>)}
            </select>
          </label>
          </>}
          {oneStudent && <span className="text-gray-500">이미 채점한 답안도 함께 보냅니다(점수는 바뀌지 않고 제안만 들어와요).</span>}
          {partCount > 1 && Array.from({ length: partCount }, (_, i) => (
            <button key={i} type="button" onClick={() => { setPart(i); setMessage('') }} aria-pressed={i === partIndex}
              className={`rounded-full px-3 py-1 font-semibold ${i === partIndex ? 'bg-indigo-600 text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
              {i + 1}번째 묶음
            </button>
          ))}
        </div>
        {chosen.length ? (
          <>
            {usedImages.length > 0 && <p className={warnClass}>{expImages.length ? `문항 그림과 실험 결과 그림이 모두 ${usedImages.length}장` : `문항·공통 안내에 그림이 ${usedImages.length}장`} 있습니다. 그림도 받아서 답안 파일과 함께 첨부해 주세요.</p>}
            {usedImages.some(img => expImages.includes(img)) && <p className={warnClass}>실험 결과 그림에 학생 이름이 찍혀 있을 수 있습니다. 첨부하기 전에 열어 보고, 이름이 있으면 지우거나 빼 주세요.</p>}
            {answerImages > 0 && <p className={warnClass}>그림이 든 답안이 {answerImages}개 있습니다. 답안 속 그림은 보내지 않으니 직접 확인해 주세요.</p>}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={downloadPrompt} className={primaryBtn}>답안 파일 받기 ({partStudents.size}명 · {chosen.length}개)</button>
              {usedImages.length > 0 && <button type="button" onClick={downloadImages} className={secondaryBtn}>그림 받기 ({usedImages.length}장)</button>}
              <button type="button" onClick={copyPrompt} className={secondaryBtn}>파일 대신 글로 복사</button>
            </div>
            <p role="status" className="text-xs font-medium text-indigo-700">{message}</p>
            {failedImages.length > 0 && (
              <p className={warnClass}>
                그림을 열어 마우스 오른쪽 버튼으로 저장하거나 복사해서 AI에 붙여 넣으세요. 어떤 그림인지 이름도 함께 알려 주면 좋습니다.{' '}
                {failedImages.map(img => <a key={img.label} href={img.src} target="_blank" rel="noopener noreferrer" className="mr-2 font-semibold underline">{img.label}</a>)}
              </p>
            )}
            <details className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">
              <summary className="cursor-pointer select-none">보낼 내용 미리 보기 ({prompt.length.toLocaleString()}자)</summary>
              <textarea ref={promptRef} readOnly rows={10} value={prompt} aria-label="AI에 보낼 내용" className={`${boxClass} mt-2 bg-white text-xs leading-relaxed text-gray-600`} />
            </details>
          </>
        ) : <p className="rounded-xl bg-gray-50 px-3 py-4 text-center text-sm text-gray-400">보낼 답안이 없습니다.</p>}
        <p className="text-xs text-gray-400">
          이름·학번 대신 번호만 들어가고, 본문에 적힌 이름과 학번도 ○○○로 가립니다. 별명처럼 걸러지지 않는 것도 있으니 보내기 전에 훑어봐 주세요.
        </p>
      </section>

      <section className="mt-5 space-y-2 border-t border-gray-100 pt-5">
        <h3 className="text-sm font-bold text-gray-700">② AI의 답을 여기에 붙여 넣기</h3>
        {result && (
          <div role="alert" className={`space-y-1 ${warnClass}`}>
            <p className="font-semibold">{result.count ? `제안 ${result.count}개를 가져왔습니다.` : '가져온 제안이 없습니다.'}</p>
            {result.problems.map(p => <p key={p}>{p}</p>)}
            {result.unknown > 0 && <p>{result.unknown}줄은 지금 목록에 없는 번호입니다. 다른 평가의 답이거나, 반 고르기로 가려진 학생일 수 있습니다.</p>}
            {!result.count && !result.problems.length && !result.unknown && <p>학생 번호(예: {targets[0]?.code})가 들어 있는 줄을 찾지 못했습니다.</p>}
            {result.count > 0 && !oneStudent && waiting.length > 0 && (
              <>
                <p>아직 제안이 없는 답안이 {waiting.length}개 남았습니다. 위의 ①은 이제 남은 답안만 보냅니다.</p>
                {questions.map(q => {
                  const codes = waiting.filter(t => t.sectionId === q.section.id).map(t => t.entry.code)
                  return codes.length > 0 && <p key={q.section.id}>{q.label}: {codes.slice(0, 12).join(', ')}{codes.length > 12 ? ` 외 ${codes.length - 12}명` : ''}</p>
                })}
              </>
            )}
          </div>
        )}
        <textarea rows={6} value={reply} onChange={e => setReply(e.target.value)} placeholder={`${targets[0]?.code || 'S01-abcdef'} | … | 근거`} aria-label="AI의 답" className={boxClass} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => dialogRef.current?.close()} className={secondaryBtn}>닫기</button>
          <button type="button" onClick={importReply} disabled={!reply.trim()} className={primaryBtn}>제안으로 가져오기</button>
        </div>
      </section>
    </dialog>
  )
}

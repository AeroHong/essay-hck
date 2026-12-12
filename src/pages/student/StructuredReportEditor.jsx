import React, { useRef } from 'react'
import RedMark from '../../components/grading/RedMark.jsx'
import GradeReasons from '../../components/grading/GradeReasons.jsx'
import EssayEditor from '../../components/EssayEditor.jsx'
import { htmlToPlainText } from '../../utils/richText.js'
import { linkifyText } from '../../utils/linkifyText.js'
import { sanitizePassageHtml } from '../../utils/sanitizeHtml.js'
import ExperimentReport from '../../components/experiment/ExperimentReport.jsx'
import DatasetSection from '../../components/data/DatasetSection.jsx'
import TableAnswerInput from '../../components/templates/TableAnswerInput.jsx'
import { tableAnswerHtml, filledCount, gridOf, toCellRows } from '../../utils/tableAnswer.js'
import SketchCanvas, { PromptInk } from '../../components/sketch/SketchCanvas.jsx'
import { PROMPT_BOX_CLASS, GROUP_BOX_CLASS } from '../../components/sketch/promptBoxes.js'
import { sectionHasAnswer } from '../../utils/sketch.js'
import { groupMap } from '../../utils/questionTree.js'
import { inkDelta } from '../../utils/inkLog.js'

function scrollToSection(id) {
  document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/**
 * 구조화된 응답(보고서 양식) 편집기. 템플릿(reportTemplates)의 섹션 순서대로 입력란을
 * 나열하고, 상단 칩으로 어떤 항목을 아직 안 썼는지 한눈에 보여준다(요청 배경: 제목을
 * 놓치지 않고 다 채우게 하는 것). 입력 위젯 자체는 자유서술과 같은 EssayEditor를 섹션마다
 * 하나씩 재사용한다 — 붙여넣기/타이핑 로깅도 그대로 따라오고, sectionId만 얹어 보낸다.
 */
export default function StructuredReportEditor({ template, sections, onChange, disabled, logInput, logKeydown, logPaste, logInk, scores, experimentResult, assignment }) {
  // 최신 섹션 묶음을 ref로 읽는다 — 이미지 업로드처럼 await 뒤에 도착하는 onChange는 예전
  // 렌더의 sections를 붙잡고 있어서, 그대로 펼치면 그사이 다른 문항에 쓴 내용이 옛 값으로
  // 되돌아간 채 자동저장됐다("쓰다가 날아갔어요"). 같은 틱에 두 번 바뀌어도 앞의 변경이
  // 살아남도록 다음 렌더를 기다리지 않고 ref를 바로 갱신한다.
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections

  if (!template) return null

  function updateSection(id, patch) {
    const latest = sectionsRef.current || {}
    const current = latest[id] || { text: '', charCount: 0 }
    const next = { ...latest, [id]: { ...current, ...patch } }
    sectionsRef.current = next
    onChange(next)
  }

  // 필기 층(그림 답안 ink, 문항 위 promptInk·groupInk)이 바뀌면 바뀐 획만 작성 과정 로그에 남긴다
  // (utils/inkLog.js) — 교사의 '작성 과정 재생'에서 글과 함께 필기도 다시 그려진다.
  function updateInk(id, field, layer, value) {
    const prevVal = (sectionsRef.current || {})[id]?.[field]
    const d = inkDelta(layer === 'ink' ? prevVal : prevVal?.items, layer === 'ink' ? value : value?.items)
    if (d) logInk?.({ sectionId: id, layer, ...d, ...(value?.w ? { w: value.w } : {}) })
    updateSection(id, { [field]: value })
  }

  let lastGroup = null
  // 문항 세트의 트리 구조: 하위 문항이 있는 문항의 공통 내용(자료·상황) — utils/questionTree.js
  const groups = groupMap(template)

  return (
    // flex-shrink-0: 지문이 있는 배정에서는 오른쪽 작성 칸(overflow-y-auto)의 flex 자식이다 —
    // EssayEditor.jsx와 같은 이유로, flexbox가 이 영역을 찌그러뜨리지 않고 실제 콘텐츠
    // 높이 그대로 렌더링한 뒤 넘치는 부분은 부모 칸 스크롤로 해결하게 한다.
    <div className="flex-shrink-0">
      {template.descriptionHtml ? (
        <div
          className="passage-rich mb-4 rounded-xl border border-gray-200 bg-white p-4 text-sm leading-relaxed text-gray-700"
          dangerouslySetInnerHTML={{ __html: sanitizePassageHtml(template.descriptionHtml) }}
        />
      ) : template.description && (
        <p
          className="text-sm text-gray-500 mb-4 whitespace-pre-wrap"
          dangerouslySetInnerHTML={{ __html: linkifyText(template.description) }}
        />
      )}

      {/* 진행 상황 칩 — 초록(작성됨)/회색(미작성), 클릭하면 그 섹션으로 스크롤 */}
      <div className="flex flex-wrap gap-1.5 mb-5 sticky top-0 bg-canvas py-2 z-10 -mx-1 px-1">
        {template.sections.map(sec => {
          const filled = sec.type === 'experiment'
            ? Boolean(experimentResult)
            : sec.type === 'dataset'
            ? true
            : sectionHasAnswer(sections[sec.id], htmlToPlainText(sections[sec.id]?.text || ''))
          return (
            <button
              key={sec.id}
              onClick={() => scrollToSection(sec.id)}
              className={`text-xs rounded-full px-2.5 py-1 border font-medium transition-colors whitespace-nowrap ${
                filled ? 'bg-green-100 text-green-700 border-green-200' : 'bg-white text-gray-400 border-gray-200'
              }`}
            >
              {filled ? '✓' : '○'} {sec.heading || sec.groupLabel || '섹션'}
            </button>
          )
        })}
      </div>

      <div className="space-y-6">
        {template.sections.map(sec => {
          const groupKey = sec.groupId || sec.groupLabel
          const showGroupHeader = groupKey && groupKey !== lastGroup
          lastGroup = groupKey
          const group = sec.groupId ? groups.get(sec.groupId) : null
          const answer = sections[sec.id] || { text: '' }

          return (
            <React.Fragment key={sec.id}>
              {showGroupHeader && (
                <div className="pt-1">
                  <h2 className="text-sm font-bold text-indigo-700 border-b border-indigo-100 pb-1.5">
                    {group?.label || sec.groupLabel}
                  </h2>
                  {group?.promptHtml && (
                    // 공통 내용 위 풀이 필기 — 그 문항 첫 칸(sec)의 groupInk에 저장(답으로 치지 않음)
                    <div className="mt-2">
                      <PromptInk
                        ink={answer.groupInk}
                        readOnly={disabled}
                        onChange={groupInk => updateInk(sec.id, 'groupInk', 'group', groupInk)}
                      >
                        <div
                          className={GROUP_BOX_CLASS}
                          dangerouslySetInnerHTML={{ __html: sanitizePassageHtml(group.promptHtml) }}
                        />
                      </PromptInk>
                    </div>
                  )}
                </div>
              )}
              <div id={`section-${sec.id}`} className={`scroll-mt-24 ${group ? 'border-l-2 border-indigo-100 pl-3' : ''}`}>
                {sec.heading && (
                  <label className="mb-1 flex items-center gap-2 text-sm font-bold text-gray-800">
                    {scores?.[sec.id] && <RedMark score={scores[sec.id].score} max={scores[sec.id].maxScore} seed={sec.id} size={64} animate />}
                    {sec.heading}
                    {sec.required && <span className="text-red-500 ml-0.5">*</span>}
                    {scores?.[sec.id] && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-600">
                        {scores[sec.id].score == null ? '채점 전' : `${scores[sec.id].score}${scores[sec.id].maxScore != null ? ` / ${scores[sec.id].maxScore}` : ''}점`}
                      </span>
                    )}
                  </label>
                )}
                <GradeReasons value={scores?.[sec.id]?.reason} />
                {sec.guidance && (
                  <p className="text-xs text-gray-400 mb-2 whitespace-pre-wrap">{sec.guidance}</p>
                )}
                {/* 서술형 문항 세트(kind: 'question_set')의 문항 본문 — 그림·서식 포함 */}
                {sec.promptHtml && (
                  // 문항 위 풀이 필기(밑줄·메모·보조선) — sections[id].promptInk, 답으로 치지 않음
                  <div className="mb-3">
                    <PromptInk
                      ink={answer.promptInk}
                      readOnly={disabled}
                      onChange={promptInk => updateInk(sec.id, 'promptInk', 'prompt', promptInk)}
                    >
                      <div
                        className={PROMPT_BOX_CLASS}
                        dangerouslySetInnerHTML={{ __html: sanitizePassageHtml(sec.promptHtml) }}
                      />
                    </PromptInk>
                  </div>
                )}
                {/* 그림 위 표시 — 문항에 배경 그림(drawImage)이 있으면 그 위에 빗금·펜으로 답한다 */}
                {sec.drawImage?.url && (
                  <div className="mb-3">
                    <SketchCanvas
                      image={sec.drawImage}
                      value={answer.ink}
                      readOnly={disabled}
                      onChange={ink => updateInk(sec.id, 'ink', 'ink', ink)}
                    />
                  </div>
                )}
                {sec.type === 'experiment' ? (
                  // 실험 결과 섹션: 입력란 대신 실험 도구(Motion Tracker·소리 측정기)에서 제출한 결과가 자동으로 들어간다
                  experimentResult
                    ? <div className="rounded-xl border border-gray-200 bg-white p-3"><ExperimentReport result={experimentResult} /></div>
                    : <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-400">
                        위의 [실험 시작]으로 실험 도구를 열어 측정·분석하고 "과제에 결과 제출"을 누르면 여기에 실험 결과가 자동으로 들어갑니다.
                      </p>
                ) : sec.type === 'dataset' ? (
                  // 공동 데이터 섹션: 내 반의 학급 데이터표(입력은 공동 데이터 화면에서)
                  <DatasetSection assignment={assignment} />
                ) : sec.type === 'table' ? (
                  // 표 입력: 칸 값(cells)과 함께 보는 화면용 표 HTML(text)을 같이 저장한다
                  <TableAnswerInput
                    spec={sec.table}
                    cells={gridOf(answer)}
                    disabled={disabled}
                    onChange={cells => updateSection(sec.id, { cellRows: toCellRows(cells), text: tableAnswerHtml(sec.table, cells), charCount: filledCount(cells) })}
                  />
                ) : sec.drawImage?.url ? null : <div>
                  <EssayEditor
                    minHeight={120}
                    value={answer.text || ''}
                    onChange={html => updateSection(sec.id, { text: html, charCount: htmlToPlainText(html).length })}
                    disabled={disabled}
                    wordLimitGuide={sec.wordLimitGuide || null}
                    onLogInput={entry => logInput?.({ ...entry, sectionId: sec.id })}
                    onLogKeydown={k => logKeydown?.(k, sec.id)}
                    onLogPaste={entry => logPaste?.({ ...entry, sectionId: sec.id })}
                    placeholder="여기에 작성하세요…"
                  />
                </div>}
              </div>
            </React.Fragment>
          )
        })}
      </div>
    </div>
  )
}

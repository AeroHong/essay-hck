import React from 'react'
import RedMark from './RedMark.jsx'
import GradeReasons from './GradeReasons.jsx'
import ExperimentReport from '../experiment/ExperimentReport.jsx'
import SketchCanvas, { PromptInk } from '../sketch/SketchCanvas.jsx'
import { PROMPT_BOX_CLASS, GROUP_BOX_CLASS } from '../sketch/promptBoxes.js'
import { ANSWER_HTML_CLASS } from '../feedback/AnnotatedAnswer.jsx'
import { sanitizeAnswerHtml, sanitizePassageHtml } from '../../utils/sanitizeHtml.js'
import { hasSketch } from '../../utils/sketch.js'
import { groupMap } from '../../utils/questionTree.js'
import { DATASET_PRINT_NOTE } from '../../utils/sectionTypes.js'

export function AnswerHtml({ html }) {
  const clean = sanitizeAnswerHtml(html || '')
  return clean
    ? <div className={ANSWER_HTML_CLASS} dangerouslySetInnerHTML={{ __html: clean }} />
    : <p className="text-sm text-gray-400">(작성 내용 없음)</p>
}

/**
 * 문항별 답안 — 읽기 전용. 인쇄물(PrintSubmissions)과 학생 결과 화면(ResultPage)이 같이 쓴다.
 * markSeed는 색연필 표시의 모양을 정하는 값(문항 → 문자열).
 */
export default function SectionsBody({ template, sub, includePrompts, includeScore, experimentResult, markSeed = sec => `${sub.id}|${sec.id}`, markSize = 40 }) {
  const sections = template?.sections || []
  if (!sections.length) return <p className="text-sm text-gray-400">양식을 불러오지 못했습니다.</p>
  const groups = groupMap(template)
  let lastGroup = null
  return (
    <div className="space-y-5">
      {sections.map(sec => {
        const groupKey = sec.groupId || sec.groupLabel
        const showGroup = groupKey && groupKey !== lastGroup
        lastGroup = groupKey
        const group = sec.groupId ? groups.get(sec.groupId) : null
        const answer = sub.sections?.[sec.id] || {}
        const showSketch = Boolean(sec.drawImage?.url)
        const html = answer.text || ''
        return (
          <React.Fragment key={sec.id}>
            {showGroup && (
              <div className="space-y-2">
                <h2 className="border-b border-gray-300 pb-1 text-sm font-bold text-gray-900">{group?.label || sec.groupLabel}</h2>
                {includePrompts && group?.promptHtml && (
                  <PromptInk ink={answer.groupInk} readOnly>
                    <div className={GROUP_BOX_CLASS} dangerouslySetInnerHTML={{ __html: sanitizePassageHtml(group.promptHtml) }} />
                  </PromptInk>
                )}
              </div>
            )}
            <div>
              <div className="print-avoid-break mb-1.5 flex items-baseline justify-between gap-3">
                {sec.heading && <h3 className="text-sm font-bold text-gray-900">{sec.heading}</h3>}
                {includeScore && sec.maxScore != null && (
                  <span className="flex items-center gap-2 text-xs text-gray-500 tabular-nums">
                    <RedMark score={answer.score} max={sec.maxScore} seed={markSeed(sec)} size={markSize} />
                    {answer.score ?? '—'} / {sec.maxScore}점
                  </span>
                )}
              </div>
              {includeScore && <GradeReasons value={sub.gradeReasons?.[sec.id]} />}
              {includePrompts && sec.promptHtml && (
                <div className="mb-2">
                  <PromptInk ink={answer.promptInk} readOnly>
                    <div className={PROMPT_BOX_CLASS} dangerouslySetInnerHTML={{ __html: sanitizePassageHtml(sec.promptHtml) }} />
                  </PromptInk>
                </div>
              )}
              {showSketch && (
                <div className="print-avoid-break mb-2">
                  {hasSketch(answer.ink)
                    ? <SketchCanvas image={sec.drawImage} value={answer.ink} readOnly />
                    : <p className="text-sm text-gray-400">(그림 위 표시 없음)</p>}
                </div>
              )}
              {sec.type === 'experiment'
                ? (experimentResult
                  ? <div className="print-avoid-break"><ExperimentReport result={experimentResult} /></div>
                  : <p className="text-sm text-gray-400">(실험 결과 미제출)</p>)
                : sec.type === 'dataset'
                  ? <p className="text-xs text-gray-500">{DATASET_PRINT_NOTE}</p>
                : (showSketch && !html ? null : <AnswerHtml html={html} />)}
            </div>
          </React.Fragment>
        )
      })}
    </div>
  )
}

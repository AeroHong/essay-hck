import React, { useLayoutEffect, useMemo, useRef } from 'react'
import { sanitizePassageHtml } from '../../utils/sanitizeHtml.js'
import { linkifyText } from '../../utils/linkifyText.js'
import { renderMathInElement } from '../../utils/mathExpression.js'
import { groupMap } from '../../utils/questionTree.js'

export const QUESTION_SHEET_CSS = `
  @page { size: A4; margin: 15mm 14mm 16mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; color: #475569; } }
  .question-sheet .passage-rich > :last-child { margin-bottom: 0; }
  .question-sheet img { break-inside: avoid; }
  .question-sheet .passage-rich img { max-height: 200mm; object-fit: contain; }
  .question-sheet .keep { break-inside: avoid; }
  .question-sheet .keep-next { break-after: avoid; }
  @media print { html, body { background: #fff !important; } }
`

function Rich({ html, className = '' }) {
  const clean = useMemo(() => sanitizePassageHtml(html || ''), [html])
  return clean ? <div className={`passage-rich text-[15px] leading-relaxed text-gray-900 ${className}`} dangerouslySetInnerHTML={{ __html: clean }} /> : null
}

/**
 * 서술형 문항 세트 한 벌을 종이 모양으로 그린다.
 * answerSheet를 켜면 학번·이름 칸과 문항마다 답안 칸이 들어간 시험지 형식이 된다.
 */
export default function QuestionSheet({ template, showDescription = true, showScore = true, answerSheet = false }) {
  const rootRef = useRef(null)
  const sections = template.sections || []
  const groups = groupMap(template)
  const total = sections.reduce((sum, s) => sum + (Number(s.maxScore) || 0), 0)

  // 켜고 끄는 항목에도 수식이 있을 수 있어, 보이는 내용이 바뀔 때마다 다시 그린다
  useLayoutEffect(() => { renderMathInElement(rootRef.current) }, [template, showDescription])

  return (
    <div ref={rootRef} className="question-sheet">
      <header className="mb-5 border-b-2 border-gray-800 pb-3">
        <div className="flex items-end justify-between gap-4">
          <h1 className="text-xl font-bold text-gray-900">{template.title || '(제목 없음)'}</h1>
          {showScore && total > 0 && <span className="flex-shrink-0 text-sm text-gray-600">총 {total}점</span>}
        </div>
        {answerSheet && (
          <div className="mt-4 flex justify-end gap-6 text-sm text-gray-800">
            <span>학번 <span className="inline-block w-28 border-b border-gray-500" /></span>
            <span>이름 <span className="inline-block w-28 border-b border-gray-500" /></span>
          </div>
        )}
      </header>

      {showDescription && (template.descriptionHtml
        ? <Rich html={template.descriptionHtml} className="mb-6 rounded-lg border border-gray-300 p-3" />
        : template.description?.trim() && (
          <div className="mb-6 whitespace-pre-wrap rounded-lg border border-gray-300 p-3 text-[15px] leading-relaxed text-gray-900" dangerouslySetInnerHTML={{ __html: linkifyText(template.description) }} />
        ))}

      <div className="space-y-7">
        {sections.map((sec, i) => {
          const group = sec.groupId ? groups.get(sec.groupId) : null
          const firstOfGroup = group && sections[i - 1]?.groupId !== sec.groupId
          return (
            <React.Fragment key={sec.id}>
              {firstOfGroup && (
                <section>
                  <h2 className="keep-next mb-2 text-base font-bold text-gray-900">{group.label}</h2>
                  <Rich html={group.promptHtml} />
                </section>
              )}
              {/* 지시문·그림·답안 칸이 쪽 경계에서 갈라지지 않게 한다(한 쪽보다 길면 브라우저가 알아서 나눈다) */}
              <section className={`keep ${group ? 'pl-4' : ''}`}>
                <div className="keep-next mb-2 flex items-baseline gap-2">
                  <h3 className={`font-bold text-gray-900 ${group ? 'text-[15px]' : 'text-base'}`}>{sec.heading}</h3>
                  {showScore && Number(sec.maxScore) > 0 && <span className="text-sm text-gray-600">[{sec.maxScore}점]</span>}
                  {sec.wordLimitGuide && <span className="text-xs text-gray-500">({sec.wordLimitGuide}자 내외)</span>}
                </div>
                <Rich html={sec.promptHtml} />
                {sec.drawImage?.url && <img src={sec.drawImage.url} alt="" className="mt-3 max-h-[200mm] max-w-full object-contain" />}
                {/* 그림 위에 답하는 문항은 그림 자체가 답안 칸이다 */}
                {answerSheet && !sec.drawImage?.url && <div className="mt-3 h-[55mm] rounded border border-gray-400" />}
              </section>
            </React.Fragment>
          )
        })}
      </div>
    </div>
  )
}

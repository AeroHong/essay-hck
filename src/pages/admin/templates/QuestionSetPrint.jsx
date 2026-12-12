import React, { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../../../App.jsx'
import { getTemplate, getTemplateKind, TEMPLATE_KIND_QUESTION_SET } from '../../../services/reportTemplates.js'
import QuestionSheet, { QUESTION_SHEET_CSS } from '../../../components/questions/QuestionSheet.jsx'

/**
 * 서술형 문항 세트 PDF 저장 — 문항 관리 목록에서 새 탭으로 연다. 브라우저 인쇄 창의 'PDF로 저장'을 쓴다
 * (수식·한글이 그림이 아닌 글자로 남는다). 탭 제목이 PDF 파일 이름이 된다.
 */
export default function QuestionSetPrint() {
  const { templateId } = useParams()
  const { user } = useAuth()
  const [template, setTemplate] = useState(null)
  const [error, setError] = useState('')
  const [showDescription, setShowDescription] = useState(true)
  const [showScore, setShowScore] = useState(true)
  const [answerSheet, setAnswerSheet] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const sheetRef = useRef(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    getTemplate(templateId).then(t => {
      if (cancelled) return
      if (!t || t.createdBy !== user.uid || getTemplateKind(t) !== TEMPLATE_KIND_QUESTION_SET) {
        setError('문항 세트가 없거나 볼 권한이 없습니다.')
        return
      }
      setTemplate(t)
      document.title = t.title || '서술형 문항'
    }).catch(err => {
      console.error('문항 세트 조회 실패:', err)
      if (!cancelled) setError('문항 세트를 불러오지 못했습니다.')
    })
    return () => { cancelled = true }
  }, [templateId, user])

  // 그림이 덜 뜬 채 저장되면 빈칸이 되므로 기다린다. 너무 오래 걸리면 8초 뒤 그냥 연다.
  async function handlePrint() {
    setPreparing(true)
    const images = [...sheetRef.current.querySelectorAll('img')].map(img => img.decode().catch(() => {}))
    await Promise.race([Promise.all(images), new Promise(resolve => setTimeout(resolve, 8000))])
    setPreparing(false)
    window.print()
  }

  if (error) return <div className="p-10 text-center text-gray-500">{error}</div>
  if (!template) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
      </div>
    )
  }

  const toggle = (label, checked, set) => (
    <label className="flex items-center gap-1.5 text-xs text-gray-600">
      <input type="checkbox" checked={checked} onChange={e => set(e.target.checked)} />
      {label}
    </label>
  )

  return (
    <div className="min-h-screen bg-canvas print:bg-white">
      <style>{QUESTION_SHEET_CSS}</style>
      <div className="sticky top-0 z-10 border-b border-gray-200 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <div className="mr-auto">
            <p className="font-bold text-gray-800">서술형 문항 PDF 저장</p>
            <p className="text-[11px] text-gray-400">인쇄 창의 대상(프린터)에서 'PDF로 저장'을 고르고, '머리글과 바닥글'은 꺼 주세요</p>
          </div>
          {(template.descriptionHtml || template.description?.trim()) && toggle('공통 안내', showDescription, setShowDescription)}
          {template.sections?.some(s => Number(s.maxScore) > 0) && toggle('배점', showScore, setShowScore)}
          {toggle('학번·이름·답안 칸', answerSheet, setAnswerSheet)}
          <button onClick={handlePrint} disabled={preparing} className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
            {preparing ? '그림 불러오는 중…' : 'PDF로 저장'}
          </button>
        </div>
      </div>
      <div ref={sheetRef} className="mx-auto my-6 max-w-[210mm] rounded-2xl border border-gray-200 bg-white p-8 shadow-sm print:m-0 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <QuestionSheet template={template} showDescription={showDescription} showScore={showScore} answerSheet={answerSheet} />
      </div>
    </div>
  )
}

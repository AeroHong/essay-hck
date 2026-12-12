import React, { useId } from 'react'
import { markKind, markPath, MARK_LABEL } from '../../utils/redMark.js'

/**
 * 빨간 색연필 채점 표시. 교사 채점 화면·학생 화면·인쇄물이 같이 쓴다. 점수나 배점이 없으면 아무것도 안 그린다.
 * @param {{score:number|null, max:number|null, seed:string, size?:number, animate?:boolean}} props
 */
export default function RedMark({ score, max, seed, size = 64, animate = false }) {
  const filterId = `wax${useId().replace(/:/g, '')}`
  const kind = markKind(score, max)
  if (!kind) return null
  const textured = size >= 40 // 작은 표시는 질감이 뭉개져서 매끈한 선으로
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={MARK_LABEL[kind]}
      className={`shrink-0 overflow-visible text-red-600 ${animate ? 'red-mark-draw' : ''}`}
    >
      {textured && (
        <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3.5" result="r" />
          <feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -5 3.6" result="g" />
          <feComposite in="r" in2="g" operator="in" />
        </filter>
      )}
      <g fill="none" stroke="currentColor" strokeWidth={textured ? 5.2 : 7} strokeLinecap="round" strokeLinejoin="round" filter={textured ? `url(#${filterId})` : undefined}>
        <path pathLength="1" d={markPath(kind, seed)} />
      </g>
    </svg>
  )
}

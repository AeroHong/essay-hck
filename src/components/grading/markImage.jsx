import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import RedMark from './RedMark.jsx'

const SIZE = 132 // 메일에는 44px로 보인다 — 고해상도 화면에서도 또렷하게 3배로 그린다
const cache = new Map()

async function draw({ score, max, id }) {
  await null // 화면을 그리는 도중(useEffect)에 불리면 flushSync가 미뤄지므로 끝난 뒤에 그린다
  const holder = document.createElement('div')
  const root = createRoot(holder)
  flushSync(() => root.render(<RedMark score={score} max={max} seed={id} size={SIZE} />))
  const svg = holder.querySelector('svg')
  svg.setAttribute('viewBox', '-6 -6 112 112') // 선 끝이 그림 밖으로 잘리지 않게
  const source = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, '#dc2626')
  root.unmount()
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  canvas.getContext('2d').drawImage(img, 0, 0, SIZE, SIZE)
  return canvas.toDataURL('image/png')
}

/**
 * 빨간 색연필 표시를 PNG로 — 메일에는 SVG가 보이지 않는다. 문항 id로 모양을 정해 학생 화면과 같게 나온다.
 * @param {{kind:string, score:number, max:number, id:string}} row utils/resultMail.js resultOf의 문항 하나
 * @returns {Promise<string>} data URL
 */
export function markImage(row) {
  const key = `${row.kind}|${row.id}`
  if (!cache.has(key)) cache.set(key, draw(row).catch(err => { cache.delete(key); throw err }))
  return cache.get(key)
}

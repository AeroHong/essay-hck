// 빨간 색연필 채점 표시의 모양 — ○ 만점, △ 부분점수, ／ 0점. 같은 seed면 늘 같은 모양이라
// 다시 열어도 바뀌지 않고, 학생·문항마다 조금씩 달라 손으로 그린 것처럼 보인다. 좌표는 100×100.

function hash(text) {
  let h = 2166136261
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619)
  return (h >>> 0) % 9973
}

/** @returns {'full'|'partial'|'zero'|null} 점수나 배점이 없으면 null */
export function markKind(score, max) {
  if (score == null || !(Number(max) > 0)) return null
  if (score >= max) return 'full'
  return score > 0 ? 'partial' : 'zero'
}

export const MARK_LABEL = { full: '만점', partial: '부분점수', zero: '0점' }

export function markPath(kind, seed) {
  const k = hash(seed)
  const rand = i => { const x = Math.sin((k * 31 + i) * 127.1 + 11.7) * 43758.5; return x - Math.floor(x) }
  const j = (i, a) => (rand(i) - 0.5) * a
  const p = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`
  if (kind === 'full') {
    // 한 바퀴를 조금 넘겨 돌며 바깥으로 벌어지는 선
    const start = -1.9 + j(1, 0.7)
    const sweep = Math.PI * 2 + 0.55 + rand(2) * 0.3
    const points = Array.from({ length: 33 }, (_, i) => {
      const a = start + (i / 32) * sweep
      const r = 40 + (i / 32) * 5 + Math.sin(a * 2 + k) * 2.2
      return p(50 + Math.cos(a) * r * 1.03, 50 + Math.sin(a) * r * 0.95)
    })
    return `M${points.join('L')}`
  }
  if (kind === 'partial') {
    const x = 50 + j(1, 8)
    const y = 10 + j(2, 6)
    return `M${p(x, y)}Q${p(27 + j(7, 7), 48 + j(8, 6))} ${p(10 + j(3, 6), 86 + j(4, 6))}` +
      `Q${p(50 + j(9, 6), 89 + j(10, 7))} ${p(91 + j(5, 6), 84 + j(6, 6))}` +
      `Q${p(72 + j(11, 7), 46 + j(12, 6))} ${p(x - 4, y - 5)}`
  }
  return `M${p(84 + j(1, 8), 8 + j(2, 6))}Q${p(52 + j(3, 12), 46 + j(4, 9))} ${p(14 + j(5, 8), 93 + j(6, 6))}`
}

import { parseLevel } from './dataCollection.js'

// 공동 데이터 설계 ↔ 편집 표(변수 한 표 + 역할 열).
// 저장 형식(utils/dataCollection.js의 design: factors·constants·measures·derived)은 그대로 두고,
// 편집 화면에서만 모든 변수를 한 표의 행으로 다룬다. 편집 중에는 숫자 칸도 글자 그대로 둔다("0." 같은 중간 입력).
//
// 역할(role): split = 독립·모둠별로 나눠 맡기, all = 독립·모든 모둠이 재기, constant = 고정값,
//             measure = 측정(학생 입력), derived = 계산
// 같은 역할끼리의 앞뒤 순서는 저장할 때도 지킨다(조건 표시 순서, 계산 열의 앞뒤 의존).

export const ROLES = [
  { id: 'split', label: '독립 · 모둠별 나눠 맡기', short: '독립(나눠 맡기)', tone: 'indigo' },
  { id: 'all', label: '독립 · 모든 모둠이 재기', short: '독립(모두 재기)', tone: 'violet' },
  { id: 'constant', label: '고정값', short: '고정값', tone: 'gray' },
  { id: 'measure', label: '측정 (학생 입력)', short: '측정', tone: 'amber' },
  { id: 'derived', label: '계산', short: '계산', tone: 'green' }
]

let rowSeq = 0
export function newRowId() {
  rowSeq += 1
  return `r${Date.now().toString(36)}${rowSeq}`
}

export function emptyRow(role = 'measure') {
  return { id: newRowId(), role, symbol: '', label: '', unit: '', levelsText: '', value: '', min: '', max: '', decimals: role === 'derived' ? '3' : '2', formula: '' }
}

const str = v => (v === null || v === undefined ? '' : String(v))

/** 저장된 설계 → 편집 상태 { title, question, teamCount, trials, rows } */
export function designToEditor(design) {
  const d = design || {}
  const rows = [
    ...(d.factors || []).map(f => ({ ...emptyRow(f.split ? 'split' : 'all'), symbol: str(f.symbol), label: str(f.label), unit: str(f.unit), levelsText: (f.levels || []).join(', ') })),
    ...(d.constants || []).map(c => ({ ...emptyRow('constant'), symbol: str(c.symbol), label: str(c.label), unit: str(c.unit), value: str(c.value) })),
    ...(d.measures || []).map(m => ({ ...emptyRow('measure'), symbol: str(m.symbol), label: str(m.label), unit: str(m.unit), min: str(m.min), max: str(m.max), decimals: str(m.decimals) })),
    ...(d.derived || []).map(x => ({ ...emptyRow('derived'), symbol: str(x.symbol), label: str(x.label), unit: str(x.unit), formula: str(x.formula), decimals: str(x.decimals) }))
  ]
  return { title: str(d.title), question: str(d.question), teamCount: str(d.teamCount || ''), trials: str(d.trials || ''), rows }
}

function splitLevels(text) {
  return String(text || '').split(/[,，]/).map(parseLevel).filter(v => v !== null)
}

function numOrNull(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** 편집 상태 → 저장할 설계. 편집 상태가 아닌(이미 설계 모양인) 값이 오면 숫자만 정리해 돌려준다. */
export function editorToDesign(state) {
  const s = state || {}
  if (!Array.isArray(s.rows)) return legacyNormalize(s)
  const t = v => String(v ?? '').trim()
  const of = role => s.rows.filter(r => r.role === role)
  return {
    title: t(s.title),
    question: t(s.question),
    teamCount: Number(s.teamCount),
    trials: Number(s.trials),
    factors: s.rows.filter(r => r.role === 'split' || r.role === 'all').map(r => ({
      symbol: t(r.symbol), label: t(r.label), unit: t(r.unit), levels: splitLevels(r.levelsText), split: r.role === 'split'
    })),
    constants: of('constant').map(r => ({ symbol: t(r.symbol), label: t(r.label), unit: t(r.unit), value: numOrNull(r.value) ?? t(r.value) })),
    measures: of('measure').map(r => ({ symbol: t(r.symbol), label: t(r.label), unit: t(r.unit), min: numOrNull(r.min), max: numOrNull(r.max), decimals: numOrNull(r.decimals) })),
    derived: of('derived').map(r => ({ symbol: t(r.symbol), label: t(r.label), unit: t(r.unit), formula: t(r.formula), decimals: numOrNull(r.decimals) }))
  }
}

/** 예전 편집 상태(설계 모양 + _levelsText)도 받아 준다 */
function legacyNormalize(d) {
  return editorToDesign(designToEditor({
    ...d,
    factors: (d.factors || []).map(f => ({ ...f, levels: f._levelsText !== undefined ? splitLevels(f._levelsText) : f.levels }))
  }))
}

// 공동 데이터 수집 — 화면과 무관한 순수 함수 모음(테스트: dataCollection.test.js).
//
// 실험 설계(design)는 어떤 실험이든 같은 틀로 적는다 — 단진자는 이 틀에 값을 채운 프리셋일 뿐이다.
//   factors   독립 변수. split=true면 수준 조합을 모둠끼리 나눠 맡고(예: 길이·질량), false면 모든 모둠이
//             모든 수준을 잰다(예: 초기각).
//   constants 고정값(예: 잰 주기 수 N = 10) — 계산 열에서 쓸 수 있다.
//   measures  학생이 입력하는 측정값(숫자).
//   derived   계산 열 — 기호로 쓴 식(예: "t / N", "T^2"). 앞에 정의된 기호만 쓸 수 있다.
//   trials    조건마다 반복 횟수, teamCount 모둠 수.
// 기호(symbol)는 식에서 쓰는 이름이자 저장 키다(예: L, m, θ, t, T). 학생이 보는 이름은 label·unit.

export const ROW_ID_PATTERN = /^t\d{1,2}-\d{1,3}$/

// ─── 설계 ────────────────────────────────────────────────────

export const DESIGN_PRESETS = {
  pendulum: {
    label: '단진자의 주기',
    design: {
      title: '단진자의 주기',
      question: '진자의 길이, 추의 질량, 초기각을 바꾸면 주기는 어떻게 달라지는가?',
      factors: [
        { symbol: 'L', label: '길이', unit: 'm', levels: [0.5, 0.7, 0.9, 1.1], split: true },
        { symbol: 'm', label: '질량', unit: 'g', levels: [50, 100], split: true },
        { symbol: 'θ', label: '초기각', unit: '°', levels: [10, 30, 45], split: false }
      ],
      constants: [{ symbol: 'N', label: '잰 주기 수', unit: '회', value: 10 }],
      measures: [{ symbol: 't', label: '10주기 시간', unit: 's', min: 0, max: null, decimals: 2 }],
      derived: [
        { symbol: 'T', label: '주기', unit: 's', formula: 't / N', decimals: 3 },
        { symbol: 'T2', label: '주기의 제곱', unit: 's²', formula: 'T^2', decimals: 4 }
      ],
      trials: 3,
      teamCount: 8
    }
  },
  incline: {
    label: '경사각별 이동 시간',
    design: {
      title: '경사각에 따른 수레의 이동 시간',
      question: '빗면의 경사각을 바꾸면 같은 거리를 내려오는 데 걸리는 시간과 가속도는 어떻게 달라지는가?',
      factors: [{ symbol: 'θ', label: '경사각', unit: '°', levels: [5, 10, 15, 20], split: true }],
      constants: [{ symbol: 'd', label: '이동 거리', unit: 'm', value: 1 }],
      measures: [{ symbol: 't', label: '이동 시간', unit: 's', min: 0, max: null, decimals: 2 }],
      derived: [{ symbol: 'a', label: '가속도', unit: 'm/s²', formula: '2*d / t^2', decimals: 3 }],
      trials: 3,
      teamCount: 4
    }
  },
  // 문제해결 실험: 공식이 드러나지 않게 계산 열을 두지 않고 학생이 구한 값(파장·음속)을 직접 입력한다.
  // 행 하나 = 공명 모드 하나(모둠마다 최대 4개). 파이프 번호는 모둠마다 하나씩.
  resonance: {
    label: '정상파로 소리의 속력 측정',
    design: {
      title: '정상파로 소리의 속력 측정',
      question: '파이프와 스마트기기로 공기 중 소리의 속력을 측정하라.',
      factors: [{ symbol: 'P', label: '파이프 번호', unit: '번', levels: [1, 2, 3, 4, 5, 6, 7, 8], split: true }],
      constants: [],
      measures: [
        { symbol: 'n', label: '정상파 모드', unit: '차', min: 0, max: null, decimals: 0 },
        { symbol: 'f', label: '공명 진동수', unit: 'Hz', min: 20, max: 5000, decimals: 1 },
        { symbol: 'L', label: '관의 길이', unit: 'm', min: 0, max: 3, decimals: 3 },
        { symbol: 'lam', label: '파장', unit: 'm', min: 0, max: 10, decimals: 3 },
        { symbol: 'v', label: '계산한 음속', unit: 'm/s', min: 0, max: 1000, decimals: 1 }
      ],
      derived: [],
      trials: 4,
      teamCount: 8
    }
  },
  blank: {
    label: '빈 설계에서 시작',
    design: {
      title: '',
      question: '',
      factors: [{ symbol: 'x', label: '독립 변수', unit: '', levels: [1, 2, 3], split: true }],
      constants: [],
      measures: [{ symbol: 'y', label: '측정값', unit: '', min: null, max: null, decimals: 2 }],
      derived: [],
      trials: 3,
      teamCount: 6
    }
  }
}

export function cloneDesign(design) {
  return JSON.parse(JSON.stringify(design))
}

// \p{Nd}(0-9 같은 십진 숫자)만 — \p{N}이면 '²'까지 글자로 읽어 'T²'가 기호 하나가 된다.
const SYMBOL_PATTERN = /^[\p{L}_][\p{L}\p{Nd}_]*$/u
const RESERVED = new Set(['pi', 'e', 'sqrt', 'abs', 'sin', 'cos', 'tan', 'ln', 'log', 'exp', 'rad', 'deg'])

/** 숫자처럼 보이면 숫자로, 아니면 글자로(범주형 수준, 예: "나무", "쇠"). */
export function parseLevel(raw) {
  const s = String(raw ?? '').trim()
  if (s === '') return null
  const n = Number(s)
  return Number.isFinite(n) ? n : s
}

/** 설계에서 쓰는 모든 기호 — 순서: 독립 변수 → 고정값 → 측정값 → 계산 열 */
export function designSymbols(design) {
  return [
    ...(design.factors || []).map(v => ({ ...v, kind: 'factor' })),
    ...(design.constants || []).map(v => ({ ...v, kind: 'constant' })),
    ...(design.measures || []).map(v => ({ ...v, kind: 'measure' })),
    ...(design.derived || []).map(v => ({ ...v, kind: 'derived' }))
  ]
}

/**
 * 설계 검사 — 문제 목록(한국어 문장)을 돌려준다. 빈 배열이면 저장 가능.
 * 저장된 행이 있는 상태에서 고치면 예전 행과 어긋날 수 있으니, 그 경고는 화면에서 따로 한다.
 */
export function validateDesign(design) {
  const errors = []
  if (!design) return ['실험 설계가 없습니다.']
  const teamCount = Number(design.teamCount)
  const trials = Number(design.trials)
  if (!Number.isInteger(teamCount) || teamCount < 1 || teamCount > 20) errors.push('모둠 수는 1~20 사이의 정수여야 합니다.')
  if (!Number.isInteger(trials) || trials < 1 || trials > 20) errors.push('반복 횟수는 1~20 사이의 정수여야 합니다.')
  if (!design.factors?.length) errors.push('독립 변수를 하나 이상 넣어 주세요.')
  if (!design.measures?.length) errors.push('측정값을 하나 이상 넣어 주세요.')

  const seen = new Set()
  for (const v of designSymbols(design)) {
    const sym = String(v.symbol || '').trim()
    const name = v.label || sym || '(이름 없음)'
    if (!sym) { errors.push(`'${name}'의 기호를 입력해 주세요.`); continue }
    if (!SYMBOL_PATTERN.test(sym)) errors.push(`기호 '${sym}'는 글자로 시작하고 글자·숫자·_만 쓸 수 있습니다.`)
    if (RESERVED.has(sym)) errors.push(`기호 '${sym}'는 식에서 쓰는 이름이라 쓸 수 없습니다.`)
    if (seen.has(sym)) errors.push(`기호 '${sym}'가 두 번 이상 쓰였습니다.`)
    seen.add(sym)
    if (!String(v.label || '').trim()) errors.push(`기호 '${sym}'의 이름을 입력해 주세요.`)
    if (v.kind === 'factor') {
      const levels = (v.levels || []).filter(l => l !== null && l !== '')
      if (levels.length === 0) errors.push(`'${name}'의 수준(값)을 하나 이상 넣어 주세요.`)
      if (new Set(levels.map(String)).size !== levels.length) errors.push(`'${name}'에 같은 수준이 두 번 있습니다.`)
    }
    if (v.kind === 'constant' && !Number.isFinite(Number(v.value))) errors.push(`고정값 '${name}'에는 숫자를 넣어 주세요.`)
  }

  // 계산 열은 앞에서 정의된 숫자 기호만 쓸 수 있다.
  const numeric = new Set([
    ...(design.factors || []).filter(f => (f.levels || []).every(l => typeof l === 'number')).map(f => f.symbol),
    ...(design.constants || []).map(c => c.symbol),
    ...(design.measures || []).map(m => m.symbol)
  ])
  for (const d of design.derived || []) {
    try {
      const ast = parseFormula(d.formula)
      for (const id of formulaIdentifiers(ast)) {
        if (!numeric.has(id)) errors.push(`계산 열 '${d.label || d.symbol}'의 식에 모르는 기호 '${id}'가 있습니다(앞에서 정의한 숫자 기호만 쓸 수 있어요).`)
      }
    } catch (err) {
      errors.push(`계산 열 '${d.label || d.symbol}'의 식을 읽을 수 없습니다: ${err.message}`)
    }
    numeric.add(d.symbol)
  }
  if (errors.length === 0 && planRowCount(design) > 400) errors.push('전체 측정 행이 400개를 넘습니다. 수준·반복 수를 줄여 주세요.')
  return errors
}

/**
 * 설계 → 보고서 양식 설명(Ⅰ. 실험 개요) 글 — 배정 화면의 '설계에서 실험 개요 채우기'.
 * 학생이 읽는 문장이라 기호보다 이름·단위를 앞세우고, 계산 열만 식을 함께 보인다.
 */
export function designOverviewText(design) {
  const d = design || {}
  const unit = u => (u ? ` ${u}` : '')
  const lines = ['Ⅰ. 실험 개요']
  if (d.title) lines.push(`· 실험: ${d.title}`)
  if (d.question) lines.push(`· 탐구 질문: ${d.question}`)
  const factors = (d.factors || []).map(f =>
    `${f.label} ${(f.levels || []).join('·')}${unit(f.unit)} (${f.split ? '모둠별로 나눠 맡음' : '모든 모둠이 잼'})`)
  if (factors.length) lines.push(`· 바꾸는 조건(독립 변수): ${factors.join(', ')}`)
  const constants = (d.constants || []).map(c => `${c.label} ${c.value}${unit(c.unit)}`)
  if (constants.length) lines.push(`· 고정값: ${constants.join(', ')}`)
  const measures = (d.measures || []).map(m => `${m.label}${m.unit ? ` (${m.unit})` : ''}`)
  if (measures.length) lines.push(`· 재는 값: ${measures.join(', ')} — 조건마다 ${d.trials || 1}회`)
  const derived = (d.derived || []).map(x => `${x.label} ${x.symbol} = ${x.formula}`)
  if (derived.length) lines.push(`· 계산: ${derived.join(', ')}`)
  if (d.teamCount) lines.push(`· 모둠: ${d.teamCount}개 모둠이 측정해 학급 데이터 하나로 모은다.`)
  return lines.join('\n')
}

// ─── 배정표 ──────────────────────────────────────────────────

function cartesian(factors) {
  return factors.reduce(
    (acc, f) => acc.flatMap(combo => (f.levels || []).map(level => ({ ...combo, [f.symbol]: level }))),
    [{}]
  )
}

/**
 * 모둠별 조건 배정. split 변수의 수준 조합을 모둠에 나눠 준다 —
 * 모둠이 조합보다 많으면 조합을 처음부터 다시 돌려 같은 조건을 여러 모둠이 반복하고,
 * 적으면 한 모둠이 여러 조합을 맡는다. split=false 변수는 모든 모둠이 전부 잰다.
 * @returns {Array<{team:number, splitCombos:object[]}>}
 */
export function teamAssignments(design) {
  const teamCount = Number(design.teamCount) || 1
  const splitCombos = cartesian((design.factors || []).filter(f => f.split))
  const teams = Array.from({ length: teamCount }, (_, i) => ({ team: i + 1, splitCombos: [] }))
  if (teamCount >= splitCombos.length) {
    teams.forEach((t, i) => t.splitCombos.push(splitCombos[i % splitCombos.length]))
  } else {
    splitCombos.forEach((combo, i) => teams[i % teamCount].splitCombos.push(combo))
  }
  return teams
}

/**
 * 측정 행 계획 — 학생이 채울 칸 전부. id는 `t{모둠}-{모둠 안 순번}`(저장 문서 ID).
 * @returns {Array<{id:string, team:number, seq:number, trial:number, cond:object}>}
 */
export function planRows(design) {
  const trials = Number(design.trials) || 1
  const allCombos = cartesian((design.factors || []).filter(f => !f.split))
  const rows = []
  for (const { team, splitCombos } of teamAssignments(design)) {
    let seq = 0
    for (const splitCombo of splitCombos) {
      for (const allCombo of allCombos) {
        // 변수 순서를 설계 순서대로 맞춘다(표 열 순서와 같게).
        const merged = { ...splitCombo, ...allCombo }
        const cond = Object.fromEntries((design.factors || []).map(f => [f.symbol, merged[f.symbol]]))
        for (let trial = 1; trial <= trials; trial += 1) {
          seq += 1
          rows.push({ id: `t${team}-${seq}`, team, seq, trial, cond })
        }
      }
    }
  }
  return rows
}

export function planRowCount(design) {
  const trials = Number(design.trials) || 1
  const allCount = cartesian((design.factors || []).filter(f => !f.split)).length
  return teamAssignments(design).reduce((sum, t) => sum + t.splitCombos.length * allCount * trials, 0)
}

/** 화면에 보여 줄 조건 문구 — "길이 0.5 m · 질량 50 g" */
export function formatCond(design, cond, { only } = {}) {
  return (design.factors || [])
    .filter(f => !only || only.includes(f.symbol))
    .map(f => `${f.label} ${cond?.[f.symbol] ?? '?'}${f.unit ? ` ${f.unit}` : ''}`)
    .join(' · ')
}

// ─── 계산 열(식) ─────────────────────────────────────────────

const FUNCTIONS = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  rad: x => (x * Math.PI) / 180,
  deg: x => (x * 180) / Math.PI
}
const CONSTANTS = { pi: Math.PI, π: Math.PI, e: Math.E }

function tokenize(src) {
  const tokens = []
  const s = String(src ?? '')
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) { i += 1; continue }
    if (/[0-9.]/.test(c)) {
      const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i)
      if (!m) throw new Error(`숫자를 읽을 수 없습니다: ${s.slice(i, i + 5)}`)
      tokens.push({ t: 'num', v: Number(m[0]) })
      i += m[0].length
      continue
    }
    const id = s.slice(i).match(/^[\p{L}_][\p{L}\p{Nd}_]*/u)
    if (id) { tokens.push({ t: 'id', v: id[0] }); i += id[0].length; continue }
    if ('+-*/^(),×÷²'.includes(c)) {
      if (c === '×') tokens.push({ t: 'op', v: '*' })
      else if (c === '÷') tokens.push({ t: 'op', v: '/' })
      else if (c === '²') { tokens.push({ t: 'op', v: '^' }); tokens.push({ t: 'num', v: 2 }) }
      else tokens.push({ t: 'op', v: c })
      i += 1
      continue
    }
    throw new Error(`쓸 수 없는 글자 '${c}'`)
  }
  return tokens
}

/** 식 → 구문 트리. 지원: + - * / ^ 괄호, 함수 sqrt abs sin cos tan ln log exp rad deg, 상수 pi e */
export function parseFormula(src) {
  const tokens = tokenize(src)
  if (tokens.length === 0) throw new Error('식이 비어 있습니다')
  let pos = 0
  const peek = () => tokens[pos]
  const isOp = v => peek()?.t === 'op' && peek().v === v
  const expect = v => {
    if (!isOp(v)) throw new Error(`'${v}'가 필요합니다`)
    pos += 1
  }

  function expr() {
    let node = term()
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++].v
      node = { op, a: node, b: term() }
    }
    return node
  }
  function term() {
    let node = unary()
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = tokens[pos++].v
        node = { op, a: node, b: unary() }
      } else if (peek() && (peek().t === 'num' || peek().t === 'id' || isOp('('))) {
        node = { op: '*', a: node, b: unary() } // 2L, 2(a+b) 같은 곱 생략
      } else return node
    }
  }
  function unary() {
    if (isOp('-')) { pos += 1; return { op: 'neg', a: unary() } }
    if (isOp('+')) { pos += 1; return unary() }
    return power()
  }
  function power() {
    const base = primary()
    if (isOp('^')) { pos += 1; return { op: '^', a: base, b: unary() } }
    return base
  }
  function primary() {
    const tok = peek()
    if (!tok) throw new Error('식이 덜 끝났습니다')
    if (tok.t === 'num') { pos += 1; return { num: tok.v } }
    if (tok.t === 'id') {
      pos += 1
      if (FUNCTIONS[tok.v] && isOp('(')) {
        pos += 1
        const arg = expr()
        expect(')')
        return { fn: tok.v, a: arg }
      }
      if (FUNCTIONS[tok.v]) throw new Error(`${tok.v} 다음에는 괄호가 필요합니다`)
      return { id: tok.v }
    }
    if (isOp('(')) { pos += 1; const node = expr(); expect(')'); return node }
    throw new Error(`'${tok.v}' 자리가 이상합니다`)
  }

  const ast = expr()
  if (pos < tokens.length) throw new Error(`'${tokens[pos].v}' 자리가 이상합니다`)
  return ast
}

/** 식에 쓰인 기호(상수 pi·e 제외) */
export function formulaIdentifiers(ast, out = new Set()) {
  if (!ast) return out
  if (ast.id && !(ast.id in CONSTANTS)) out.add(ast.id)
  formulaIdentifiers(ast.a, out)
  formulaIdentifiers(ast.b, out)
  return out
}

/** 구문 트리 계산 — 값이 없거나 계산할 수 없으면 null(0으로 채우지 않는다). */
export function evalFormula(ast, scope) {
  if ('num' in ast) return ast.num
  if (ast.id) {
    if (ast.id in CONSTANTS && !(ast.id in scope)) return CONSTANTS[ast.id]
    const v = scope[ast.id]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  }
  if (ast.fn) {
    const a = evalFormula(ast.a, scope)
    if (a === null) return null
    const r = FUNCTIONS[ast.fn](a)
    return Number.isFinite(r) ? r : null
  }
  const a = evalFormula(ast.a, scope)
  if (a === null) return null
  if (ast.op === 'neg') return -a
  const b = evalFormula(ast.b, scope)
  if (b === null) return null
  let r
  switch (ast.op) {
    case '+': r = a + b; break
    case '-': r = a - b; break
    case '*': r = a * b; break
    case '/': r = b === 0 ? NaN : a / b; break
    case '^': r = a ** b; break
    default: r = NaN
  }
  return Number.isFinite(r) ? r : null
}

/** 설계의 계산 열 식을 미리 읽어 둔다 — 행마다 다시 읽지 않게. 읽을 수 없는 식은 null. */
export function compileDerived(design) {
  return (design.derived || []).map(d => {
    try { return { ...d, ast: parseFormula(d.formula) } } catch { return { ...d, ast: null } }
  })
}

/**
 * 한 행의 모든 값(조건·고정값·측정값·계산 열) — 반올림하지 않은 원래 값.
 * @param {object} design
 * @param {{cond:object}} plan planRows의 한 행
 * @param {{values?:object}} [saved] 저장된 행 문서
 */
export function rowValues(design, plan, saved, compiled = compileDerived(design)) {
  const scope = { ...(plan?.cond || saved?.cond || {}) }
  for (const c of design.constants || []) scope[c.symbol] = Number(c.value)
  for (const m of design.measures || []) {
    const v = saved?.values?.[m.symbol]
    scope[m.symbol] = typeof v === 'number' && Number.isFinite(v) ? v : null
  }
  for (const d of compiled) scope[d.symbol] = d.ast ? evalFormula(d.ast, scope) : null
  return scope
}

/** 표시용 숫자 — 계산에는 쓰지 않는다. */
export function formatNumber(v, decimals) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return ''
  if (decimals == null || decimals === '') return String(Number(v.toPrecision(10)))
  return v.toFixed(Number(decimals))
}

/**
 * 학생 입력값 검사 — {value:number|null, error:string|null}. 빈칸은 null(지우기).
 * min/max는 '초과/미만'이 아니라 '이상/이하'가 아닌 경계 — min:0이면 0보다 커야 한다.
 */
export function parseMeasureInput(measure, raw) {
  const s = String(raw ?? '').trim().replace(',', '.')
  if (s === '') return { value: null, error: null }
  const n = Number(s)
  if (!Number.isFinite(n)) return { value: null, error: '숫자를 입력해 주세요' }
  if (measure.min != null && measure.min !== '' && !(n > Number(measure.min))) return { value: null, error: `${measure.min}보다 커야 합니다` }
  if (measure.max != null && measure.max !== '' && !(n < Number(measure.max))) return { value: null, error: `${measure.max}보다 작아야 합니다` }
  return { value: n, error: null }
}

/** 한 행이 다 채워졌는지 — 필수 측정값이 모두 숫자면 true */
export function isRowComplete(design, saved) {
  return (design.measures || []).every(m => typeof saved?.values?.[m.symbol] === 'number')
}

// ─── 모둠 편성 ───────────────────────────────────────────────

const HEADER_HINTS = {
  no: /학번|번호|id/i,
  name: /이름|성명|name/i,
  cls: /^반$|학급|class/i,
  score: /점수|성적|총점|합계|고사|시험|score|평균/i,
  team: /모둠|조|team|group/i
}

/** CSV 한 줄 파서(따옴표 처리) */
function splitCsvLine(line) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i]
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i += 1 } else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out
}

/**
 * 붙여 넣은 표 → 2차원 배열. 엑셀 복사(탭) · CSV(쉼표) · NEIS처럼 칸을 여러 칸 공백으로 띄운 글
 * ("1/16        양건우        87")을 모두 읽는다.
 */
export function textToRows(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim() !== '')
  const tab = lines.some(l => l.includes('\t'))
  return lines.map(l => {
    if (tab) return l.split('\t').map(c => c.trim())
    if (l.includes(',')) return splitCsvLine(l).map(c => c.trim())
    return l.trim().split(/\s{2,}/).map(c => c.trim())
  })
}

// NEIS의 '반/번호' — "1/16" 또는 "1/16  양건우"(한 칸에 이름까지)
const CLASS_NO = /^(\d{1,2})\s*\/\s*(\d{1,2})(?:\s+(.+))?$/
const pad2 = v => String(v).padStart(2, '0')

/**
 * 명단 표(2차원 배열) → [{no, name, cls, classNo, score, team}]. 머리글(학번·이름·점수·반·모둠)이 있으면 그걸 쓰고,
 * 없으면 생김새로 짐작한다(4~6자리 숫자 = 학번, 한글 = 이름, 나머지 숫자 = 점수).
 * "10101 홍길동"처럼 한 칸에 같이 있어도 나눈다. NEIS의 "반/번호"(예: "1/16  양건우")는 학년(grade)을 주면
 * 학번(20116)으로 바꾸고, 학년이 없으면 학번은 비우고 classNo("1/16")만 남긴다(이름으로 맞추게).
 * @param {string[][]} rows
 * @param {{grade?: string|number}} [opts]
 */
export function parseRosterRows(rows, { grade = '' } = {}) {
  const clean = (rows || []).map(r => r.map(c => String(c ?? '').trim())).filter(r => r.some(c => c))
  if (!clean.length) return []
  const header = clean[0]
  const col = {}
  header.forEach((h, i) => {
    for (const [key, re] of Object.entries(HEADER_HINTS)) {
      if (col[key] === undefined && re.test(h)) { col[key] = i; break }
    }
  })
  const hasHeader = col.name !== undefined || col.no !== undefined
  const body = hasHeader ? clean.slice(1) : clean
  if (!hasHeader) {
    const sample = body[0] || []
    sample.forEach((c, i) => {
      if (col.no === undefined && (/^\d{4,6}$/.test(c) || CLASS_NO.test(c))) col.no = i
      else if (col.name === undefined && /[가-힣]/.test(c)) col.name = i
      else if (col.score === undefined && c !== '' && Number.isFinite(Number(c))) col.score = i
    })
  }
  const g = String(grade || '').trim()
  const out = []
  for (const r of body) {
    let no = col.no !== undefined ? (r[col.no] || '') : ''
    let name = col.name !== undefined ? (r[col.name] || '') : ''
    let cls = col.cls !== undefined ? (r[col.cls] || '') : ''
    let classNo = ''
    // 반/번호 — 학번 칸에 있든 이름 칸에 같이 있든
    const slash = no.match(CLASS_NO) || (!no && name.match(CLASS_NO))
    if (slash) {
      classNo = `${Number(slash[1])}/${Number(slash[2])}`
      if (!cls) cls = String(Number(slash[1]))
      if (slash[3] && (!name || CLASS_NO.test(name))) name = slash[3]
      no = g ? `${g}${pad2(slash[1])}${pad2(slash[2])}` : ''
    }
    const joined = name.match(/^(\d{4,6})[\s\-_.]*([가-힣A-Za-z].*)$/)
    if (joined) { if (!no) no = joined[1]; name = joined[2].trim() }
    if (!no && !name) continue
    const scoreNum = col.score !== undefined ? Number(String(r[col.score] ?? '').replace(/,/g, '')) : NaN
    const teamNum = col.team !== undefined ? parseInt(r[col.team], 10) : NaN
    out.push({
      no: String(no || '').trim(),
      name: String(name || '').trim(),
      cls,
      classNo,
      score: col.score !== undefined && r[col.score] !== '' && r[col.score] !== undefined && Number.isFinite(scoreNum) ? scoreNum : null,
      team: Number.isInteger(teamNum) && teamNum > 0 ? teamNum : null
    })
  }
  return out
}

/**
 * 모둠별 점수 평균(미리보기용) — [{team, avg, n}], 점수 있는 학생만. spread = 가장 높은 평균 − 가장 낮은 평균.
 * @param {Array<{team: number|null, score?: number|null}>} list
 */
export function teamScoreStats(list, teamCount) {
  const teams = Array.from({ length: teamCount }, (_, i) => ({ team: i + 1, sum: 0, n: 0 }))
  for (const s of list) {
    if (s.team && s.team <= teamCount && typeof s.score === 'number') {
      teams[s.team - 1].sum += s.score
      teams[s.team - 1].n += 1
    }
  }
  const stats = teams.map(t => ({ team: t.team, n: t.n, avg: t.n ? t.sum / t.n : null }))
  const avgs = stats.map(t => t.avg).filter(v => v !== null)
  return { stats, spread: avgs.length > 1 ? Math.max(...avgs) - Math.min(...avgs) : null }
}

/** 명단 학번(5자리 등)에서 가장 흔한 학년(첫 자리)을 짐작 — NEIS '반/번호'를 학번으로 바꿀 때 기본값 */
export function guessGrade(members) {
  const count = {}
  for (const m of Object.values(members || {})) {
    const d = /^\d{5}$/.test(m.no || '') ? m.no[0] : ''
    if (d) count[d] = (count[d] || 0) + 1
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

/**
 * 성적 순 뱀 순서 편성 — 1→N, N→1, 1→N… 으로 돌려 모둠마다 성적이 고르게 섞인다.
 * 점수가 없는 학생은 마지막에 인원이 적은 모둠부터 채운다. 점수는 돌려주는 값에 넣지 않는다(저장 금지).
 * @returns {Array<{no, name, team}>} 학번 순
 */
export function snakeGroups(students, teamCount) {
  const n = Math.max(1, Number(teamCount) || 1)
  const withScore = students.filter(s => typeof s.score === 'number').sort((a, b) => b.score - a.score)
  const noScore = students.filter(s => typeof s.score !== 'number')
  const sizes = Array(n).fill(0)
  const out = []
  withScore.forEach((s, i) => {
    const round = Math.floor(i / n)
    const k = i % n
    const team = round % 2 === 0 ? k + 1 : n - k
    sizes[team - 1] += 1
    out.push({ no: s.no, name: s.name, team })
  })
  for (const s of noScore) {
    const min = Math.min(...sizes)
    const team = sizes.indexOf(min) + 1
    sizes[team - 1] += 1
    out.push({ no: s.no, name: s.name, team })
  }
  return out.sort((a, b) => (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true }) || a.name.localeCompare(b.name, 'ko'))
}

/** 시드가 있는 난수(같은 시드 = 같은 결과 — 미리보기가 다시 그려져도 조합이 바뀌지 않게) */
function seededRandom(seed) {
  let a = (Number(seed) || 1) >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled(list, rand) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * 상위권 1명씩 + 평균 균형(무작위) 편성.
 * 1) 성적 1등부터 모둠 수만큼을 모둠마다 한 명씩(어느 모둠인지는 무작위) 고정한다.
 * 2) 나머지는 무작위로 채운 뒤, 두 학생을 맞바꿔 모둠 평균의 흩어짐(분산)이 줄면 바꾸기를 더 나아지지 않을 때까지
 *    반복한다(상위권은 맞바꾸지 않음). 이것을 여러 번(restarts) 해서 가장 고른 조합을 고른다.
 * 3) 모둠 인원 차이는 최대 1명. 점수 없는 학생은 마지막에 인원이 적은 모둠으로(평균 계산에서는 빠짐).
 * 같은 seed면 같은 결과 — '다시 섞기'는 seed를 바꾼다. 점수는 돌려주는 값에 넣지 않는다.
 * @returns {Array<{no, name, team}>} 학번 순
 */
export function balancedGroups(students, teamCount, { seed = 1, restarts = 80 } = {}) {
  const n = Math.max(1, Number(teamCount) || 1)
  const scored = students.filter(s => typeof s.score === 'number').sort((a, b) => b.score - a.score)
  const unscored = students.filter(s => typeof s.score !== 'number')
  if (scored.length === 0) return snakeGroups(students, n)
  const rand = seededRandom(seed)
  const top = scored.slice(0, n)
  const rest = scored.slice(n)
  const total = scored.length
  const base = Math.floor(total / n)
  const extra = total % n

  let best = null
  for (let r = 0; r < restarts; r += 1) {
    // 모둠별 정원: 기본 + (무작위로 고른 extra개 모둠은 1명 더)
    const bigTeams = new Set(shuffled([...Array(n).keys()], rand).slice(0, extra))
    const capacity = Array.from({ length: n }, (_, t) => base + (bigTeams.has(t) ? 1 : 0))
    const teamOf = new Map()
    const sum = Array(n).fill(0)
    const cnt = Array(n).fill(0)
    // 상위권: 모둠마다 한 명(인원이 모둠 수보다 적으면 앞 모둠부터)
    shuffled([...Array(n).keys()], rand).slice(0, top.length).forEach((t, i) => {
      teamOf.set(top[i], t); sum[t] += top[i].score; cnt[t] += 1
    })
    // 나머지: 무작위 순서로 빈 자리에
    let t = 0
    for (const s of shuffled(rest, rand)) {
      while (cnt[t] >= capacity[t]) t = (t + 1) % n
      teamOf.set(s, t); sum[t] += s.score; cnt[t] += 1
      t = (t + 1) % n
    }
    const cost = () => {
      const avgs = sum.map((v, i) => (cnt[i] ? v / cnt[i] : 0))
      const mean = avgs.reduce((a, b) => a + b, 0) / n
      return avgs.reduce((acc, v) => acc + (v - mean) ** 2, 0)
    }
    // 맞바꾸기 — 나아지지 않을 때까지
    let current = cost()
    let improved = true
    let guard = 0
    while (improved && guard < 60) {
      improved = false
      guard += 1
      for (let i = 0; i < rest.length; i += 1) {
        for (let j = i + 1; j < rest.length; j += 1) {
          const a = rest[i]
          const b = rest[j]
          const ta = teamOf.get(a)
          const tb = teamOf.get(b)
          if (ta === tb || a.score === b.score) continue
          sum[ta] += b.score - a.score
          sum[tb] += a.score - b.score
          const next = cost()
          if (next < current - 1e-9) {
            teamOf.set(a, tb); teamOf.set(b, ta); current = next; improved = true
          } else {
            sum[ta] -= b.score - a.score
            sum[tb] -= a.score - b.score
          }
        }
      }
    }
    if (!best || current < best.cost - 1e-9) best = { cost: current, teamOf: new Map(teamOf), cnt: [...cnt] }
  }

  const out = scored.map(s => ({ no: s.no, name: s.name, team: best.teamOf.get(s) + 1 }))
  const sizes = [...best.cnt]
  for (const s of shuffled(unscored, rand)) {
    const min = Math.min(...sizes)
    const choices = sizes.map((v, i) => (v === min ? i : -1)).filter(i => i >= 0)
    const team = choices[Math.floor(rand() * choices.length)]
    sizes[team] += 1
    out.push({ no: s.no, name: s.name, team: team + 1 })
  }
  return out.sort((a, b) => (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true }) || a.name.localeCompare(b.name, 'ko'))
}

/** 명단 항목의 저장 키 — 학번이 있으면 학번, 없으면 이름 */
/** 학번(숫자 순) → 이름 순 정렬 비교 */
export function compareMembers(a, b) {
  return (a.no || '').localeCompare(b.no || '', 'ko', { numeric: true }) || (a.name || '').localeCompare(b.name || '', 'ko')
}

/**
 * 명단을 모둠별로 나눈다 — 편성 화면과 편성표 인쇄가 같이 쓴다.
 * @returns {{teams: Array<Array<{key,no,name,team}>>, none: [], missing: []}} teams[i]는 (i+1)모둠, 각각 학번 순
 */
export function groupMembersByTeam(members, teamCount) {
  const teams = Array.from({ length: Math.max(1, Number(teamCount) || 1) }, () => [])
  const none = []
  const missing = []
  for (const [key, m] of Object.entries(members || {})) {
    const entry = { key, ...m }
    if (m.missing) missing.push(entry)
    else if (m.team && m.team <= teams.length) teams[m.team - 1].push(entry)
    else none.push(entry)
  }
  teams.forEach(t => t.sort(compareMembers))
  none.sort(compareMembers)
  missing.sort(compareMembers)
  return { teams, none, missing }
}

export function memberKey(m) {
  return (m.no || '').trim() || `name:${(m.name || '').trim()}`
}

/**
 * 학생 본인이 명단의 누구인지 — 학번이 같으면 그 사람, 학번이 없으면 이름이 정확히 같은 사람(한 명일 때만).
 * @param {Record<string,{no,name,team}>} members
 * @param {{no:string, name:string}} me
 */
export function findMember(members, me) {
  const list = Object.entries(members || {})
  // Classroom 명단으로 만든 반은 로그인 계정(이메일 해시)이 가장 정확하다 — 이름 형식과 상관없이 맞는다.
  if (me.emailHash) {
    const hit = list.find(([, m]) => m.emailHash && m.emailHash === me.emailHash)
    if (hit) return { key: hit[0], ...hit[1] }
  }
  if (me.no) {
    const hit = list.find(([, m]) => m.no && m.no === me.no)
    if (hit) return { key: hit[0], ...hit[1] }
  }
  if (me.name) {
    const hits = list.filter(([, m]) => m.name === me.name)
    if (hits.length === 1) return { key: hits[0][0], ...hits[0][1] }
  }
  return null
}

/**
 * 여러 반(데이터 세트) 중 이 학생의 자리 — 모둠이 정해진 첫 반. 모둠 결과 공유(학생·교사 화면)가 쓴다.
 * @param {Array<{id, members}>} sets
 * @param {{no?: string, name?: string, emailHash?: string}} me
 * @returns {{set, team: number}|null}
 */
export function findPlacement(sets, me) {
  for (const s of sets || []) {
    const m = findMember(s.members, me)
    if (m?.team && !m.missing) return { set: s, team: m.team }
  }
  return null
}

/** "10101 김가온" 같은 표시 이름 → { no, name } (studentIdentity.js와 같은 규칙의 간단판: 앞뒤 숫자 3~10자리) */
function splitNoName(raw) {
  const text = String(raw || '').trim()
  const lead = text.match(/^[[(]?\s*(\d{3,10})\s*[\])]?\s*[-_.·,:]?\s*(.+)$/)
  if (lead) return { no: lead[1], name: lead[2].trim() }
  const trail = text.match(/^(.+?)\s*[-_.·,:]?\s*[[(]?\s*(\d{3,10})\s*[\])]?$/)
  if (trail) return { no: trail[2], name: trail[1].trim() }
  return { no: '', name: text }
}

/**
 * Classroom 명단을 반의 모둠 명단에 합친다 — 기존 편성(모둠 번호)은 지킨다.
 * - 이미 있는 학생(같은 이메일 해시)은 이름·학번만 새로 고치고 모둠은 그대로
 * - 예전에 붙여 넣어 만든 항목(해시 없음)과 학번·이름이 같으면 그 모둠을 물려받고 옛 항목은 지운다
 * - 새로 들어온 학생은 모둠 없음, Classroom에서 빠진 학생은 missing 표시(교사가 확인 후 삭제)
 * @param {Record<string, object>} members 지금 명단
 * @param {Array<{emailHash: string, displayName: string}>} roster Classroom 학생(이메일은 해시로)
 * @returns {{members: Record<string, object>, added: number, missing: number}}
 */
/**
 * 다른 배정(같은 Classroom 수업)의 모둠 편성을 이 반 명단에 옮긴다 — 같은 학생(이메일 해시 키, 없으면 학번)이면
 * 그 모둠으로, 원본에 없거나 모둠이 없던 학생은 '모둠 없음'. 명단(누가 있는지)은 이 반 것을 그대로 둔다.
 * @returns {{members, matched: number, unmatched: number, maxTeam: number}}
 */
export function applyTeamsFrom(members, sourceMembers) {
  const src = sourceMembers || {}
  const byNo = new Map(Object.values(src).filter(m => m.no && m.team && !m.missing).map(m => [m.no, m.team]))
  const next = {}
  let matched = 0
  let unmatched = 0
  let maxTeam = 0
  for (const [k, m] of Object.entries(members || {})) {
    if (m.missing) { next[k] = m; continue }
    const s = src[k]
    const team = (s && !s.missing && s.team) || (!m.emailHash && m.no && byNo.get(m.no)) || null
    if (team) { matched += 1; maxTeam = Math.max(maxTeam, team) } else unmatched += 1
    next[k] = { ...m, team }
  }
  return { members: next, matched, unmatched, maxTeam }
}

/** 편성 원본에서 모둠이 정해진 학생 수 */
export const groupedCount = members => Object.values(members || {}).filter(m => m.team && !m.missing).length

export function mergeRosterMembers(members, roster) {
  const next = { ...(members || {}) }
  const seen = new Set()
  let added = 0
  for (const s of roster) {
    if (!s.emailHash) continue
    const key = `h:${s.emailHash}`
    seen.add(key)
    const { no, name } = splitNoName(s.displayName)
    if (next[key]) {
      next[key] = { ...next[key], no, name, missing: false }
      continue
    }
    // 붙여 넣어 만든 옛 항목과 같은 사람이면 모둠을 물려받는다
    const oldKey = Object.keys(next).find(k => !next[k].emailHash && ((no && next[k].no === no) || (!no && next[k].name === name)))
    const team = oldKey ? next[oldKey].team ?? null : null
    if (oldKey) delete next[oldKey]
    else added += 1
    next[key] = { no, name, team, emailHash: s.emailHash, source: 'classroom', missing: false }
  }
  let missing = 0
  for (const [k, m] of Object.entries(next)) {
    if (m.source === 'classroom' && !seen.has(k)) {
      next[k] = { ...m, missing: true }
      missing += 1
    }
  }
  return { members: next, added, missing }
}

/**
 * 성적 표(parseRosterRows 결과)를 지금 명단 학생과 맞춰 모둠을 새로 나눈다(명단에 있는 학생만).
 * 학번이 같으면 그 학생, 학번이 없으면 이름이 같은 학생(한 명일 때만). 점수는 계산에만 쓰고 저장하지 않는다.
 * @param {Record<string, object>} members
 * @param {Array<{no, name, score, team}>} rows 성적(또는 모둠) 표 — 빈 배열이면 학번 순 차례대로
 * @param {number} teamCount
 * @param {'balanced'|'score'|'file'|'order'} mode  balanced = 상위권 1명씩 + 평균 균형, score = 지그재그
 * @returns {{teams: Record<string, number|null>, unmatchedRows: Array, matched: number}}
 */
export function regroupMembers(members, rows, teamCount, mode, { seed = 1 } = {}) {
  const entries = Object.entries(members || {}).filter(([, m]) => !m.missing)
  const rowFor = {}
  const unmatchedRows = []
  for (const r of rows || []) {
    let hit = r.no ? entries.find(([, m]) => m.no && m.no === r.no) : null
    if (!hit && r.name) {
      const byName = entries.filter(([, m]) => m.name === r.name)
      if (byName.length === 1) hit = byName[0]
    }
    if (hit) rowFor[hit[0]] = r
    else unmatchedRows.push(r)
  }
  const teams = {}
  if (mode === 'file') {
    for (const [k] of entries) {
      const t = rowFor[k]?.team
      teams[k] = t && t <= teamCount ? t : null
    }
  } else {
    const students = entries
      .map(([k, m]) => ({ no: m.no || '', name: k, score: mode === 'score' || mode === 'balanced' ? rowFor[k]?.score ?? null : null, sortNo: m.no || '' }))
      .sort((a, b) => a.sortNo.localeCompare(b.sortNo, 'ko', { numeric: true }))
    // snakeGroups·balancedGroups는 name을 그대로 돌려주므로 키를 name 자리에 실어 보낸다
    const grouped = mode === 'balanced' ? balancedGroups(students, teamCount, { seed }) : snakeGroups(students, teamCount)
    for (const s of grouped) teams[s.name] = s.team
  }
  // 미리보기용 점수(모둠 평균 표시) — 저장하지 않는다
  const scores = Object.fromEntries(Object.entries(rowFor).filter(([, r]) => typeof r.score === 'number').map(([k, r]) => [k, r.score]))
  return { teams, unmatchedRows, matched: Object.keys(rowFor).length, scores }
}

// ─── 내보내기 ────────────────────────────────────────────────

/**
 * 내보내기용 표 — [{key, header, unit, label}] 열과 값 행. 이름·계정·메모는 넣지 않는다(외부 AI에 올리는 파일).
 * @param {object} design
 * @param {Array} plan planRows 결과
 * @param {Record<string, object>} savedById 저장된 행 문서
 * @param {{includeExcluded?:boolean}} opts 기본은 분석 제외 행도 넣고 상태 열로 구분
 */
export function buildExportTable(design, plan, savedById, { includeExcluded = true, includeEmpty = false } = {}) {
  const compiled = compileDerived(design)
  const vars = [
    ...(design.factors || []),
    ...(design.constants || []),
    ...(design.measures || []),
    ...(design.derived || [])
  ]
  const columns = [
    { key: 'row_id', header: 'row_id', label: '행 번호', unit: '' },
    { key: 'team', header: 'team', label: '모둠', unit: '' },
    { key: 'trial', header: 'trial', label: '반복', unit: '' },
    ...vars.map(v => ({
      key: v.symbol,
      header: `${v.label}${v.unit ? ` (${v.unit})` : ''} [${v.symbol}]`,
      label: v.label,
      unit: v.unit || '',
      formula: v.formula || ''
    })),
    { key: 'status', header: 'status', label: '상태', unit: '' }
  ]
  const rows = []
  for (const p of plan) {
    const saved = savedById[p.id]
    const complete = isRowComplete(design, saved)
    const excluded = Boolean(saved?.excluded)
    if (!complete && !includeEmpty) continue
    if (excluded && !includeExcluded) continue
    const values = rowValues(design, p, saved, compiled)
    const status = excluded ? 'excluded' : !complete ? 'missing' : saved?.flag ? 'check' : 'valid'
    rows.push({
      row_id: `T${p.team}-${String(p.seq).padStart(2, '0')}`,
      team: p.team,
      trial: p.trial,
      ...Object.fromEntries(vars.map(v => [v.symbol, cleanFloat(values[v.symbol])])),
      status
    })
  }
  return { columns, rows }
}

/** 16.8/10 = 1.6800000000000002 같은 이진 부동소수점 찌꺼기를 유효숫자 12자리로 정리(측정 정밀도보다 훨씬 많음) */
function cleanFloat(v) {
  if (typeof v !== 'number') return v ?? null
  return Number.isFinite(v) ? Number(v.toPrecision(12)) : null
}

export const STATUS_LABELS = {
  valid: '유효',
  check: '검토 필요(학생이 이상 표시)',
  excluded: '분석 제외(교사 지정)',
  missing: '미입력'
}

function csvCell(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(v)
  let s = String(v)
  // 스프레드시트 수식으로 해석되지 않게(=, +, -, @로 시작하는 글자)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV 글 — 한글 엑셀에서 깨지지 않게 BOM을 붙인다. */
export function tableToCsv({ columns, rows }) {
  const lines = [columns.map(c => csvCell(c.header)).join(',')]
  for (const r of rows) lines.push(columns.map(c => csvCell(r[c.key])).join(','))
  return `﻿${lines.join('\r\n')}\r\n`
}

/** 파일 이름에 못 쓰는 글자 정리 */
export function safeFileName(s) {
  return String(s || 'data').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'data'
}

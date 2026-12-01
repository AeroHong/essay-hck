import React, { useMemo } from 'react'
import {
  DESIGN_PRESETS, cloneDesign, validateDesign, teamAssignments, planRowCount, formatCond, parseLevel
} from '../../utils/dataCollection.js'

/**
 * 공동 데이터 수집의 실험 설계 편집기(범용) — 배정 편집기 안에 들어간다.
 * 값은 편집하는 동안 글자 그대로 두고(숫자 칸에 "0." 같은 중간 입력 허용), 저장할 때 normalizeDesign으로 정리한다.
 * 독립 변수 수준은 쉼표로 적는다(_levelsText에 원문, levels에 읽은 값).
 */
export default function DesignEditor({ design, onChange, locked = false }) {
  const errors = useMemo(() => validateDesign(normalizeDesign(design)), [design])
  const preview = useMemo(() => {
    if (errors.length) return null
    const d = normalizeDesign(design)
    return { teams: teamAssignments(d), total: planRowCount(d), d }
  }, [design, errors])

  const set = patch => onChange({ ...design, ...patch })
  const setItem = (listKey, idx, patch) => set({ [listKey]: design[listKey].map((it, i) => (i === idx ? { ...it, ...patch } : it)) })
  const removeItem = (listKey, idx) => set({ [listKey]: design[listKey].filter((_, i) => i !== idx) })
  const addItem = (listKey, item) => set({ [listKey]: [...(design[listKey] || []), item] })

  function loadPreset(key) {
    if (!window.confirm(`'${DESIGN_PRESETS[key].label}' 설계로 바꿀까요? 지금 적은 설계는 사라집니다.`)) return
    onChange(toEditorDesign(cloneDesign(DESIGN_PRESETS[key].design)))
  }

  const input = 'w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:bg-gray-50'
  const small = `${input} text-center`
  const head = 'text-[11px] font-semibold text-gray-400'

  return (
    <div className="space-y-4">
      {locked && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          이미 측정을 시작했다면 설계를 바꿀 때 주의하세요 — 모둠 수·수준·반복 수를 바꾸면 행 배치가 달라집니다.
          저장된 행은 원래 조건을 같이 기억하지만, 이런 값은 수업 전에만 바꾸는 것을 권합니다.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-gray-500">예시 설계 불러오기</span>
        {Object.entries(DESIGN_PRESETS).map(([key, p]) => (
          <button key={key} type="button" onClick={() => loadPreset(key)} className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50">
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={head}>실험 이름</span>
          <input className={input} value={design.title || ''} onChange={e => set({ title: e.target.value })} placeholder="예: 단진자의 주기" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={head}>모둠 수</span>
            <input type="number" min={1} max={20} className={small} value={design.teamCount ?? ''} onChange={e => set({ teamCount: e.target.value })} />
          </label>
          <label className="block">
            <span className={head}>조건마다 반복</span>
            <input type="number" min={1} max={20} className={small} value={design.trials ?? ''} onChange={e => set({ trials: e.target.value })} />
          </label>
        </div>
      </div>
      <label className="block">
        <span className={head}>탐구 질문 (학생 입력 화면 위에 보여요)</span>
        <textarea rows={2} className={`${input} resize-none`} value={design.question || ''} onChange={e => set({ question: e.target.value })} />
      </label>

      <Block
        title="독립 변수"
        hint="바꿔 가며 재는 조건. '모둠별로 나눠 맡기'는 수준 조합을 모둠끼리 나누고, '모든 모둠이 다 재기'는 모둠마다 모든 수준을 잽니다. 수준은 쉼표로 구분해요(글자도 됨: 나무, 쇠)."
        onAdd={() => addItem('factors', { symbol: '', label: '', unit: '', levels: [], _levelsText: '', split: false })}
        addLabel="+ 독립 변수"
      >
        {(design.factors || []).map((f, i) => (
          <Row key={i} onRemove={() => removeItem('factors', i)}>
            <Cell w="w-16" label="기호"><input className={small} value={f.symbol} onChange={e => setItem('factors', i, { symbol: e.target.value })} placeholder="L" /></Cell>
            <Cell w="w-28" label="이름"><input className={input} value={f.label} onChange={e => setItem('factors', i, { label: e.target.value })} placeholder="길이" /></Cell>
            <Cell w="w-16" label="단위"><input className={small} value={f.unit} onChange={e => setItem('factors', i, { unit: e.target.value })} placeholder="m" /></Cell>
            <Cell w="flex-1 min-w-[10rem]" label="수준 (쉼표로)">
              <input
                className={input}
                value={f._levelsText ?? (f.levels || []).join(', ')}
                onChange={e => setItem('factors', i, { _levelsText: e.target.value, levels: splitLevels(e.target.value) })}
                placeholder="0.5, 0.7, 0.9"
              />
            </Cell>
            <Cell w="w-40" label="배정">
              <select className={input} value={f.split ? 'split' : 'all'} onChange={e => setItem('factors', i, { split: e.target.value === 'split' })}>
                <option value="split">모둠별로 나눠 맡기</option>
                <option value="all">모든 모둠이 다 재기</option>
              </select>
            </Cell>
          </Row>
        ))}
      </Block>

      <Block
        title="고정값 (선택)"
        hint="실험 내내 같은 값. 계산 열의 식에서 기호로 쓸 수 있어요(예: 잰 주기 수 N = 10)."
        onAdd={() => addItem('constants', { symbol: '', label: '', unit: '', value: '' })}
        addLabel="+ 고정값"
      >
        {(design.constants || []).map((c, i) => (
          <Row key={i} onRemove={() => removeItem('constants', i)}>
            <Cell w="w-16" label="기호"><input className={small} value={c.symbol} onChange={e => setItem('constants', i, { symbol: e.target.value })} placeholder="N" /></Cell>
            <Cell w="w-40" label="이름"><input className={input} value={c.label} onChange={e => setItem('constants', i, { label: e.target.value })} placeholder="잰 주기 수" /></Cell>
            <Cell w="w-16" label="단위"><input className={small} value={c.unit} onChange={e => setItem('constants', i, { unit: e.target.value })} /></Cell>
            <Cell w="w-24" label="값"><input className={small} value={c.value} onChange={e => setItem('constants', i, { value: e.target.value })} placeholder="10" /></Cell>
          </Row>
        ))}
      </Block>

      <Block
        title="측정값"
        hint="학생이 입력하는 숫자. 최솟값·최댓값을 넣으면 그 범위 밖 값은 저장되지 않아요(예: 시간은 최솟값 0 → 0보다 커야 함)."
        onAdd={() => addItem('measures', { symbol: '', label: '', unit: '', min: '', max: '', decimals: 2 })}
        addLabel="+ 측정값"
      >
        {(design.measures || []).map((m, i) => (
          <Row key={i} onRemove={() => removeItem('measures', i)}>
            <Cell w="w-16" label="기호"><input className={small} value={m.symbol} onChange={e => setItem('measures', i, { symbol: e.target.value })} placeholder="t" /></Cell>
            <Cell w="w-40" label="이름"><input className={input} value={m.label} onChange={e => setItem('measures', i, { label: e.target.value })} placeholder="10주기 시간" /></Cell>
            <Cell w="w-16" label="단위"><input className={small} value={m.unit} onChange={e => setItem('measures', i, { unit: e.target.value })} placeholder="s" /></Cell>
            <Cell w="w-20" label="최솟값(초과)"><input className={small} value={m.min ?? ''} onChange={e => setItem('measures', i, { min: e.target.value })} /></Cell>
            <Cell w="w-20" label="최댓값(미만)"><input className={small} value={m.max ?? ''} onChange={e => setItem('measures', i, { max: e.target.value })} /></Cell>
            <Cell w="w-16" label="소수 자리"><input className={small} value={m.decimals ?? ''} onChange={e => setItem('measures', i, { decimals: e.target.value })} /></Cell>
          </Row>
        ))}
      </Block>

      <Block
        title="계산 열 (선택)"
        hint="측정값으로 자동 계산하는 열. 앞에서 정의한 기호로 식을 써요: + − × ÷ ^ 괄호, sqrt( ), sin( )·cos( )(라디안, 도는 rad(θ)), ln( ), log( ), pi. 계산은 반올림 없이 하고 소수 자리는 보여 줄 때만 써요."
        onAdd={() => addItem('derived', { symbol: '', label: '', unit: '', formula: '', decimals: 3 })}
        addLabel="+ 계산 열"
      >
        {(design.derived || []).map((d, i) => (
          <Row key={i} onRemove={() => removeItem('derived', i)}>
            <Cell w="w-16" label="기호"><input className={small} value={d.symbol} onChange={e => setItem('derived', i, { symbol: e.target.value })} placeholder="T" /></Cell>
            <Cell w="w-32" label="이름"><input className={input} value={d.label} onChange={e => setItem('derived', i, { label: e.target.value })} placeholder="주기" /></Cell>
            <Cell w="w-16" label="단위"><input className={small} value={d.unit} onChange={e => setItem('derived', i, { unit: e.target.value })} placeholder="s" /></Cell>
            <Cell w="flex-1 min-w-[8rem]" label="식"><input className={`${input} font-mono`} value={d.formula} onChange={e => setItem('derived', i, { formula: e.target.value })} placeholder="t / N" /></Cell>
            <Cell w="w-16" label="소수 자리"><input className={small} value={d.decimals ?? ''} onChange={e => setItem('derived', i, { decimals: e.target.value })} /></Cell>
          </Row>
        ))}
      </Block>

      {errors.length > 0 ? (
        <ul className="list-disc space-y-0.5 rounded-lg bg-red-50 py-2 pl-7 pr-3 text-xs text-red-700">
          {errors.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      ) : preview && (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
          <p className="mb-2 text-xs font-bold text-indigo-800">
            배정표 미리보기 — 모둠 {preview.teams.length}개 · 전체 {preview.total}행
          </p>
          <div className="grid grid-cols-1 gap-1 text-xs text-gray-700 sm:grid-cols-2">
            {preview.teams.map(t => (
              <div key={t.team} className="flex gap-2">
                <span className="w-12 flex-shrink-0 font-semibold text-indigo-700">{t.team}모둠</span>
                <span>
                  {t.splitCombos.map(c => formatCond(preview.d, c, { only: Object.keys(c) }) || '공통 조건').join(' / ')}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-gray-500">
            {splitSummary(preview.d)}
          </p>
        </div>
      )}
    </div>
  )
}

function splitSummary(d) {
  const all = (d.factors || []).filter(f => !f.split)
  const perCombo = all.reduce((n, f) => n * f.levels.length, 1) * d.trials
  const allText = all.length ? `${all.map(f => f.label).join('·')}의 모든 수준 × ` : ''
  return `각 모둠은 맡은 조건마다 ${allText}${d.trials}회 = ${perCombo}행을 잽니다.`
}

function Block({ title, hint, children, onAdd, addLabel }) {
  return (
    <div className="rounded-xl border border-gray-200 p-3">
      <p className="text-sm font-bold text-gray-800">{title}</p>
      <p className="mb-2 text-[11px] text-gray-400">{hint}</p>
      <div className="space-y-2">{children}</div>
      <button type="button" onClick={onAdd} className="mt-2 text-xs font-medium text-indigo-600 hover:text-indigo-800">{addLabel}</button>
    </div>
  )
}

function Row({ children, onRemove }) {
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg bg-gray-50 p-2">
      {children}
      <button type="button" onClick={onRemove} title="삭제" className="px-1.5 pb-1.5 text-gray-300 hover:text-red-500">✕</button>
    </div>
  )
}

function Cell({ w, label, children }) {
  return (
    <label className={`block ${w}`}>
      <span className="text-[10px] text-gray-400">{label}</span>
      {children}
    </label>
  )
}

function splitLevels(text) {
  return String(text).split(/[,，]/).map(parseLevel).filter(v => v !== null)
}

function numOrNull(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** 편집기 상태 → 저장할 설계(숫자 정리, 편집용 필드 제거) */
export function normalizeDesign(design) {
  const d = design || {}
  const str = v => String(v ?? '').trim()
  return {
    title: str(d.title),
    question: str(d.question),
    teamCount: Number(d.teamCount),
    trials: Number(d.trials),
    factors: (d.factors || []).map(f => ({
      symbol: str(f.symbol), label: str(f.label), unit: str(f.unit),
      levels: f._levelsText !== undefined ? splitLevels(f._levelsText) : (f.levels || []),
      split: Boolean(f.split)
    })),
    constants: (d.constants || []).map(c => ({ symbol: str(c.symbol), label: str(c.label), unit: str(c.unit), value: numOrNull(c.value) ?? c.value })),
    measures: (d.measures || []).map(m => ({
      symbol: str(m.symbol), label: str(m.label), unit: str(m.unit),
      min: numOrNull(m.min), max: numOrNull(m.max), decimals: numOrNull(m.decimals)
    })),
    derived: (d.derived || []).map(x => ({
      symbol: str(x.symbol), label: str(x.label), unit: str(x.unit), formula: str(x.formula), decimals: numOrNull(x.decimals)
    }))
  }
}

/** 저장된 설계 → 편집기 상태(수준 원문 채우기) */
export function toEditorDesign(design) {
  const d = cloneDesign(design)
  d.factors = (d.factors || []).map(f => ({ ...f, _levelsText: (f.levels || []).join(', ') }))
  return d
}

import React, { useMemo, useState } from 'react'
import {
  validateDesign, teamAssignments, planRowCount, planRows, formatCond, rowValues, compileDerived, formatNumber, parseMeasureInput
} from '../../utils/dataCollection.js'
import { ROLES, emptyRow, designToEditor, editorToDesign } from '../../utils/designRows.js'

// 배정 화면이 쓰는 이름 그대로(편집 상태 ↔ 저장 설계)
export const normalizeDesign = editorToDesign
export const toEditorDesign = designToEditor

const ROLE_STYLE = {
  split: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  all: 'bg-violet-50 text-violet-800 border-violet-200',
  constant: 'bg-gray-100 text-gray-700 border-gray-200',
  measure: 'bg-amber-50 text-amber-900 border-amber-200',
  derived: 'bg-emerald-50 text-emerald-800 border-emerald-200'
}

/**
 * 공동 데이터 수집의 실험 설계 편집기(범용) — 변수 한 표 + 역할 열, 오른쪽에 배정표·학생 입력 한 줄 미리보기.
 * design은 편집 상태(utils/designRows.js designToEditor)이고, 저장할 때 normalizeDesign으로 설계로 바꾼다.
 */
export default function DesignEditor({ design, onChange, locked = false }) {
  const normalized = useMemo(() => editorToDesign(design), [design])
  const errors = useMemo(() => validateDesign(normalized), [normalized])
  const preview = useMemo(() => {
    if (errors.length) return null
    return { teams: teamAssignments(normalized), total: planRowCount(normalized), first: planRows(normalized)[0] }
  }, [normalized, errors])
  // 미리보기 한 줄의 시험 값 — 계산식이 맞는지 바로 확인용(저장 안 함)
  const [sample, setSample] = useState({})

  const set = patch => onChange({ ...design, ...patch })
  const setRow = (idx, patch) => set({ rows: design.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)) })
  const removeRow = idx => set({ rows: design.rows.filter((_, i) => i !== idx) })
  const moveRow = (idx, dir) => {
    const next = [...design.rows]
    const target = idx + dir
    if (target < 0 || target >= next.length) return
    ;[next[idx], next[target]] = [next[target], next[idx]]
    set({ rows: next })
  }
  const addRow = role => set({ rows: [...design.rows, emptyRow(role)] })

  const input = 'w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300'
  const small = `${input} text-center`
  // 줄 안에 나란히 놓는 작은 칸(폭을 따로 준다 — w-full이 붙으면 세로로 늘어진다)
  const tiny = 'rounded-lg border border-gray-200 px-1.5 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-indigo-300'
  const head = 'text-[11px] font-semibold text-gray-500'

  const sampleValues = preview?.first
    ? rowValues(normalized, preview.first, {
      values: Object.fromEntries((normalized.measures || []).map(m => [m.symbol, parseMeasureInput(m, sample[m.symbol] ?? '').value]))
    }, compileDerived(normalized))
    : null

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        {locked && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            이미 측정을 시작했다면 설계를 바꿀 때 주의하세요 — 모둠 수·수준·반복 수를 바꾸면 행 배치가 달라집니다.
            저장된 행은 원래 조건을 같이 기억하지만, 이런 값은 수업 전에만 바꾸는 것을 권합니다.
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_100px_110px]">
          <label className="block">
            <span className={head}>실험 이름</span>
            <input className={input} value={design.title} onChange={e => set({ title: e.target.value })} placeholder="예: 단진자의 주기" />
          </label>
          <label className="block">
            <span className={head}>모둠 수</span>
            <input type="number" min={1} max={20} className={small} value={design.teamCount} onChange={e => set({ teamCount: e.target.value })} />
          </label>
          <label className="block">
            <span className={head}>조건마다 반복</span>
            <input type="number" min={1} max={20} className={small} value={design.trials} onChange={e => set({ trials: e.target.value })} />
          </label>
        </div>
        <label className="block">
          <span className={head}>탐구 질문 (학생 입력 화면 위에 보여요)</span>
          <input className={input} value={design.question} onChange={e => set({ question: e.target.value })} placeholder="예: 진자의 길이를 바꾸면 주기는 어떻게 달라지는가?" />
        </label>

        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
            <span className="text-sm font-bold text-gray-800">변수</span>
            <span className="text-[11px] text-gray-500">역할만 고르면 돼요 · 계산 식은 위에 있는 기호로 써요(+ − × ÷ ^ 괄호, sqrt( ), sin( )(라디안, 도는 rad(θ)), ln( ), pi)</span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead className="bg-gray-50 text-left text-[11px] text-gray-500">
                <tr>
                  <th className="px-2 py-2 font-semibold">역할</th>
                  <th className="w-16 px-2 py-2 font-semibold">기호</th>
                  <th className="w-36 px-2 py-2 font-semibold">이름</th>
                  <th className="w-16 px-2 py-2 font-semibold">단위</th>
                  <th className="px-2 py-2 font-semibold">값 · 수준 · 식</th>
                  <th className="w-20 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {design.rows.map((r, i) => (
                  <tr key={r.id} className="border-t border-gray-100 align-top">
                    <td className="px-2 py-1.5">
                      <select
                        value={r.role}
                        onChange={e => setRow(i, { role: e.target.value, decimals: r.decimals || (e.target.value === 'derived' ? '3' : '2') })}
                        className={`w-[10.5rem] rounded-lg border px-1.5 py-1.5 text-xs font-bold ${ROLE_STYLE[r.role]}`}
                        aria-label="역할"
                      >
                        {ROLES.map(role => <option key={role.id} value={role.id}>{role.label}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5"><input className={`${small} font-mono`} value={r.symbol} onChange={e => setRow(i, { symbol: e.target.value })} placeholder="L" aria-label="기호" /></td>
                    <td className="px-2 py-1.5"><input className={input} value={r.label} onChange={e => setRow(i, { label: e.target.value })} placeholder="이름" aria-label="이름" /></td>
                    <td className="px-2 py-1.5"><input className={small} value={r.unit} onChange={e => setRow(i, { unit: e.target.value })} placeholder="m" aria-label="단위" /></td>
                    <td className="px-2 py-1.5">
                      {(r.role === 'split' || r.role === 'all') && (
                        <input className={input} value={r.levelsText} onChange={e => setRow(i, { levelsText: e.target.value })} placeholder="수준을 쉼표로: 0.5, 0.7, 0.9" aria-label="수준" />
                      )}
                      {r.role === 'constant' && (
                        <input className={`${tiny} w-28`} value={r.value} onChange={e => setRow(i, { value: e.target.value })} placeholder="값" aria-label="값" />
                      )}
                      {r.role === 'measure' && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                          <input className={`${tiny} w-16`} value={r.min} onChange={e => setRow(i, { min: e.target.value })} placeholder="최소" aria-label="최솟값(초과)" />
                          <span>초과</span>
                          <input className={`${tiny} w-16`} value={r.max} onChange={e => setRow(i, { max: e.target.value })} placeholder="최대" aria-label="최댓값(미만)" />
                          <span>미만 · 소수</span>
                          <input className={`${tiny} w-12`} value={r.decimals} onChange={e => setRow(i, { decimals: e.target.value })} aria-label="소수 자리" />
                          <span>자리</span>
                        </div>
                      )}
                      {r.role === 'derived' && (
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                          <span className="whitespace-nowrap font-mono text-gray-700">{r.symbol || '?'} =</span>
                          <input className={`${input} font-mono`} value={r.formula} onChange={e => setRow(i, { formula: e.target.value })} placeholder="t / N" aria-label="식" />
                          <span className="whitespace-nowrap">소수</span>
                          <input className={`${tiny} w-12`} value={r.decimals} onChange={e => setRow(i, { decimals: e.target.value })} aria-label="소수 자리" />
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-1 py-1.5 text-right">
                      <button type="button" onClick={() => moveRow(i, -1)} disabled={i === 0} className="px-1 text-gray-300 hover:text-indigo-600 disabled:opacity-30" aria-label="위로">▲</button>
                      <button type="button" onClick={() => moveRow(i, 1)} disabled={i === design.rows.length - 1} className="px-1 text-gray-300 hover:text-indigo-600 disabled:opacity-30" aria-label="아래로">▼</button>
                      <button type="button" onClick={() => removeRow(i)} className="px-1 text-gray-300 hover:text-red-500" aria-label="변수 삭제">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ROLES.map(role => (
              <button key={role.id} type="button" onClick={() => addRow(role.id)} className={`rounded-full border px-2.5 py-1 text-xs font-medium hover:opacity-80 ${ROLE_STYLE[role.id]}`}>
                + {role.short}
              </button>
            ))}
          </div>
        </div>

        {errors.length > 0 && (
          <ul className="list-disc space-y-0.5 rounded-lg bg-red-50 py-2 pl-7 pr-3 text-xs text-red-700">
            {errors.map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        )}
      </div>

      {/* 미리보기 */}
      <aside className="space-y-4 rounded-xl bg-gray-50 p-4 lg:self-start">
        {preview ? (
          <>
            <div>
              <p className="mb-2 text-sm font-bold text-gray-800">배정표 미리보기 · {preview.total}행</p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {preview.teams.map(t => (
                  <div key={t.team} className="rounded-lg border border-gray-200 bg-white px-2 py-1.5">
                    <b className="text-indigo-700">{t.team}모둠</b>{' '}
                    <span className="text-gray-700">{t.splitCombos.map(c => formatCond(normalized, c, { only: Object.keys(c) }) || '공통 조건').join(' / ')}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-gray-600">{splitSummary(normalized)}</p>
            </div>
            {preview.first && (normalized.measures || []).length > 0 && (
              <div>
                <p className="mb-1 text-sm font-bold text-gray-800">학생 입력 화면 한 줄</p>
                <p className="mb-2 text-[11px] text-gray-500">측정값을 넣어 보면 계산 열이 맞는지 바로 볼 수 있어요(저장 안 함).</p>
                <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
                  <p className="text-xs font-semibold text-gray-800">{formatCond(normalized, preview.first.cond, { only: normalized.factors.filter(f => !f.split).map(f => f.symbol) }) || '측정'} · 1회째</p>
                  <div className="flex flex-wrap items-end gap-3">
                    {normalized.measures.map(m => (
                      <label key={m.symbol} className="flex flex-col">
                        <span className="text-[10px] text-gray-500">{m.label}{m.unit && ` (${m.unit})`}</span>
                        <input
                          inputMode="decimal"
                          value={sample[m.symbol] ?? ''}
                          onChange={e => setSample(prev => ({ ...prev, [m.symbol]: e.target.value }))}
                          className="h-9 w-20 rounded-lg border border-gray-300 px-2 text-sm"
                          placeholder="시험 값"
                        />
                      </label>
                    ))}
                    {(normalized.derived || []).map(d => (
                      <div key={d.symbol} className="flex flex-col text-emerald-700">
                        <span className="text-[10px] text-emerald-600">{d.label}{d.unit && ` (${d.unit})`}</span>
                        <span className="h-9 pt-1.5 text-sm tabular-nums">{formatNumber(sampleValues?.[d.symbol], d.decimals) || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-gray-500">왼쪽의 고칠 곳을 고치면 배정표와 학생 입력 화면 미리보기가 나와요.</p>
        )}
      </aside>
    </div>
  )
}

function splitSummary(d) {
  const all = (d.factors || []).filter(f => !f.split)
  const perCombo = all.reduce((n, f) => n * f.levels.length, 1) * d.trials
  const allText = all.length ? `${all.map(f => f.label).join('·')}의 모든 수준 × ` : ''
  return `각 모둠은 맡은 조건마다 ${allText}${d.trials}회 = ${perCombo}행을 잽니다.`
}

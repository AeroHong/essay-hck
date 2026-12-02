import { describe, it, expect } from 'vitest'
import { designToEditor, editorToDesign, emptyRow } from './designRows.js'
import { DESIGN_PRESETS, validateDesign, planRowCount } from './dataCollection.js'

describe('설계 ↔ 편집 표', () => {
  it('모든 예시 설계가 표로 갔다 돌아와도 같다', () => {
    for (const [key, p] of Object.entries(DESIGN_PRESETS)) {
      const back = editorToDesign(designToEditor(p.design))
      expect(back, key).toEqual(p.design)
    }
  })

  it('단진자: 역할 순서대로 7행', () => {
    const rows = designToEditor(DESIGN_PRESETS.pendulum.design).rows
    expect(rows.map(r => r.role)).toEqual(['split', 'split', 'all', 'constant', 'measure', 'derived', 'derived'])
    expect(rows[0].levelsText).toBe('0.5, 0.7, 0.9, 1.1')
  })

  it('행 순서를 섞어도 역할별 앞뒤 순서는 지킨다', () => {
    const ed = designToEditor(DESIGN_PRESETS.pendulum.design)
    ed.rows = [ed.rows[6], ed.rows[2], ed.rows[4], ed.rows[0], ed.rows[5], ed.rows[3], ed.rows[1]]
    const d = editorToDesign(ed)
    expect(d.factors.map(f => f.symbol)).toEqual(['θ', 'L', 'm'])
    expect(d.derived.map(x => x.symbol)).toEqual(['T2', 'T'])
    // T2 = T^2가 T보다 앞이면 검사에서 걸린다(계산 열은 앞에서 정의된 기호만)
    expect(validateDesign(d).join()).toContain("모르는 기호 'T'")
  })

  it('역할을 바꾸면 그 역할의 칸으로 저장', () => {
    const ed = designToEditor(DESIGN_PRESETS.pendulum.design)
    ed.rows[2].role = 'split' // 초기각도 모둠별로
    const d = editorToDesign(ed)
    expect(d.factors.find(f => f.symbol === 'θ').split).toBe(true)
    expect(planRowCount(d)).toBe(72) // 24조합을 8모둠이 나눠 맡음 → 모둠당 3조합×3회
  })

  it('편집 중 글자(숫자 칸) 정리, 예전 편집 상태도 받는다', () => {
    const ed = { title: ' 실험 ', question: '', teamCount: '4', trials: '2', rows: [
      { ...emptyRow('split'), symbol: 'x', label: '조건', levelsText: '1, 2, 나무' },
      { ...emptyRow('measure'), symbol: 'y', label: '값', min: '0', max: '', decimals: '1' }
    ] }
    const d = editorToDesign(ed)
    expect(d.factors[0].levels).toEqual([1, 2, '나무'])
    expect(d.measures[0]).toMatchObject({ min: 0, max: null, decimals: 1 })
    expect(d.title).toBe('실험')
    const legacy = { ...DESIGN_PRESETS.incline.design, factors: [{ ...DESIGN_PRESETS.incline.design.factors[0], _levelsText: '5, 10' }] }
    expect(editorToDesign(legacy).factors[0].levels).toEqual([5, 10])
  })
})

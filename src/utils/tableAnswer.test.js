import { describe, it, expect } from 'vitest'
import { normalizeTableSpec, fitCells, filledCount, tableAnswerHtml, pasteIntoCells, gridOf, toCellRows } from './tableAnswer.js'
import { sectionHasAnswer } from './sketch.js'

const spec = { corner: '모드', columns: ['진동수(Hz)', '파장(m)'], rows: ['기본', '2차'] }

describe('표 입력 응답', () => {
  it('설정 다듬기 — 빈 열은 빼고, 끝의 빈 행은 줄이고, 비면 기본값', () => {
    expect(normalizeTableSpec({ columns: [' a ', ''], rows: ['x', '', ''] })).toEqual({ corner: '', columns: ['a'], rows: ['x'] })
    expect(normalizeTableSpec({})).toEqual({ corner: '', columns: ['값'], rows: ['', '', ''] })
  })

  it('칸을 표 크기에 맞추고 쓴 값은 같은 자리에', () => {
    expect(fitCells(spec, [['287', '1.2', 'x'], ['574']])).toEqual([['287', '1.2'], ['574', '']])
    expect(filledCount([['287', ' '], ['', '1']])).toBe(2)
  })

  it('HTML — 제목 행·열, 글자 이스케이프', () => {
    const html = tableAnswerHtml(spec, [['<b>287</b>', ''], ['', '']])
    expect(html).toContain('class="et-table et-hrow et-hcol"')
    expect(html).toContain('<td>모드</td><td>진동수(Hz)</td>')
    expect(html).toContain('&lt;b&gt;287&lt;/b&gt;')
    // 행 제목이 하나도 없으면 제목 열을 만들지 않는다
    expect(tableAnswerHtml({ columns: ['a'], rows: ['', ''] }, [])).not.toContain('et-hcol')
  })

  it('스프레드시트 붙여넣기는 여러 칸에 나눠 넣고, 한 값이면 null', () => {
    const cells = fitCells(spec, [])
    expect(pasteIntoCells(cells, 0, 0, '287\t1.14\n574\t0.57\n')).toEqual([['287', '1.14'], ['574', '0.57']])
    expect(pasteIntoCells(cells, 1, 1, '9\t9\n9')).toEqual([['', ''], ['', '9']])
    expect(pasteIntoCells(cells, 0, 0, '287')).toBeNull()
  })

  it('다 썼는지는 제목이 아니라 학생 칸으로', () => {
    const empty = { cellRows: toCellRows([['', ''], ['', '']]), text: tableAnswerHtml(spec, []) }
    expect(sectionHasAnswer(empty, '모드 진동수(Hz) 파장(m) 기본 2차')).toBe(false)
    expect(sectionHasAnswer({ ...empty, cellRows: toCellRows([['287', ''], ['', '']]) }, '')).toBe(true)
    // 저장 형식은 배열 안에 배열이 없어야 한다(Firestore)
    expect(toCellRows([['1', '2']])).toEqual([{ c: ['1', '2'] }])
    expect(gridOf({ cellRows: [{ c: ['1', 2] }] })).toEqual([['1', '2']])
  })
})

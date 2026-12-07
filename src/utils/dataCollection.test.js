import { describe, it, expect } from 'vitest'
import { groupMembersByTeam } from './dataCollection.js'
import {
  DESIGN_PRESETS, cloneDesign, validateDesign, teamAssignments, planRows, planRowCount,
  parseFormula, evalFormula, rowValues, parseMeasureInput, textToRows, parseRosterRows,
  snakeGroups, findMember, buildExportTable, tableToCsv, formatCond, designOverviewText,
  mergeRosterMembers, regroupMembers, guessGrade, teamScoreStats, balancedGroups
} from './dataCollection.js'

const pendulum = () => cloneDesign(DESIGN_PRESETS.pendulum.design)

describe('설계 프리셋', () => {
  it('모든 프리셋이 검사를 통과한다', () => {
    for (const [key, p] of Object.entries(DESIGN_PRESETS)) {
      expect(validateDesign(p.design), key).toEqual([])
    }
  })
})

describe('단진자 배정표', () => {
  it('24조건 × 3회 = 72행, 모둠당 9행, 조건마다 3행', () => {
    const rows = planRows(pendulum())
    expect(rows).toHaveLength(72)
    expect(planRowCount(pendulum())).toBe(72)
    for (let t = 1; t <= 8; t += 1) expect(rows.filter(r => r.team === t)).toHaveLength(9)
    const byCond = {}
    for (const r of rows) {
      const k = JSON.stringify(r.cond)
      byCond[k] = (byCond[k] || 0) + 1
    }
    expect(Object.keys(byCond)).toHaveLength(24)
    expect(Object.values(byCond).every(n => n === 3)).toBe(true)
  })

  it('계획서 표처럼 1모둠 0.5 m·50 g, 2모둠 0.5 m·100 g', () => {
    const teams = teamAssignments(pendulum())
    expect(teams[0].splitCombos).toEqual([{ L: 0.5, m: 50 }])
    expect(teams[1].splitCombos).toEqual([{ L: 0.5, m: 100 }])
    expect(teams[7].splitCombos).toEqual([{ L: 1.1, m: 100 }])
  })

  it('행 id는 모둠-순번이고 겹치지 않는다', () => {
    const ids = planRows(pendulum()).map(r => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids[0]).toBe('t1-1')
  })

  it('모둠이 조합보다 적으면 한 모둠이 여러 조합, 많으면 반복', () => {
    const d = pendulum()
    d.teamCount = 4
    expect(teamAssignments(d).map(t => t.splitCombos.length)).toEqual([2, 2, 2, 2])
    d.teamCount = 10
    const t = teamAssignments(d)
    expect(t[8].splitCombos).toEqual(t[0].splitCombos)
    expect(planRows(d)).toHaveLength(90)
  })

  it('조건 문구', () => {
    expect(formatCond(pendulum(), { L: 0.5, m: 50, θ: 10 })).toBe('길이 0.5 m · 질량 50 g · 초기각 10 °')
  })
})

describe('계산 열', () => {
  it('16.80 s / 10 = 1.68 s, 제곱 2.8224 s²', () => {
    const d = pendulum()
    const plan = planRows(d)[0]
    const v = rowValues(d, plan, { values: { t: 16.8 } })
    expect(v.T).toBeCloseTo(1.68, 12)
    expect(v.T2).toBeCloseTo(2.8224, 12)
  })

  it('측정값이 없으면 계산 열도 비운다(0으로 채우지 않음)', () => {
    const d = pendulum()
    const v = rowValues(d, planRows(d)[0], null)
    expect(v.t).toBeNull()
    expect(v.T).toBeNull()
  })

  it('식 문법: 우선순위·함수·곱 생략·유니코드 기호', () => {
    const calc = (f, s = {}) => evalFormula(parseFormula(f), s)
    expect(calc('2 + 3 * 4')).toBe(14)
    expect(calc('-2^2')).toBe(-4)
    expect(calc('2^3^2')).toBe(512)
    expect(calc('4*pi^2*L/T^2', { L: 1, T: 2 })).toBeCloseTo(Math.PI ** 2, 12)
    expect(calc('2L', { L: 3 })).toBe(6)
    expect(calc('sin(rad(θ))', { θ: 30 })).toBeCloseTo(0.5, 12)
    expect(calc('sqrt(x)', { x: -1 })).toBeNull()
    expect(calc('1/x', { x: 0 })).toBeNull()
    expect(calc('T²', { T: 3 })).toBe(9)
  })

  it('잘못된 식은 설계 검사에서 걸린다', () => {
    const d = pendulum()
    d.derived[0].formula = 't / Q'
    expect(validateDesign(d).join()).toContain("모르는 기호 'Q'")
    d.derived[0].formula = 't / (N'
    expect(validateDesign(d).join()).toContain('읽을 수 없습니다')
  })

  it('기호 중복·예약어를 거른다', () => {
    const d = pendulum()
    d.measures[0].symbol = 'N'
    expect(validateDesign(d).join()).toContain('두 번 이상')
    d.measures[0].symbol = 'pi'
    expect(validateDesign(d).join()).toContain('식에서 쓰는 이름')
  })
})

describe('측정값 입력 검사', () => {
  const m = { min: 0, max: null }
  it('음수·0·숫자 아님을 거른다', () => {
    expect(parseMeasureInput(m, '-1').error).toBeTruthy()
    expect(parseMeasureInput(m, '0').error).toBeTruthy()
    expect(parseMeasureInput(m, 'abc').error).toBeTruthy()
    expect(parseMeasureInput(m, 'NaN').error).toBeTruthy()
    expect(parseMeasureInput(m, '16,8')).toEqual({ value: 16.8, error: null })
    expect(parseMeasureInput(m, '')).toEqual({ value: null, error: null })
  })
})

describe('모둠 편성', () => {
  it('머리글 있는 엑셀 복사본을 읽는다', () => {
    const rows = textToRows('반\t학번\t이름\t중간고사\n1\t10101\t김가\t88\n1\t10102\t이나\t\n')
    expect(parseRosterRows(rows)).toEqual([
      { no: '10101', name: '김가', cls: '1', classNo: '', score: 88, team: null },
      { no: '10102', name: '이나', cls: '1', classNo: '', score: null, team: null }
    ])
  })

  it('머리글이 없어도 생김새로 짐작하고, "10101 홍길동" 한 칸도 나눈다', () => {
    expect(parseRosterRows(textToRows('10101,김가,90\n10102,이나,80'))[1]).toMatchObject({ no: '10102', name: '이나', score: 80 })
    expect(parseRosterRows(textToRows('이름,점수\n10103 박다,70'))[0]).toMatchObject({ no: '10103', name: '박다', score: 70 })
  })

  it('뱀 순서: 1등은 1모둠, 4·5등은 4모둠(모둠 4개)', () => {
    const students = Array.from({ length: 8 }, (_, i) => ({ no: String(10101 + i), name: `s${i}`, score: 100 - i }))
    const g = Object.fromEntries(snakeGroups(students, 4).map(s => [s.no, s.team]))
    expect([g['10101'], g['10102'], g['10103'], g['10104']]).toEqual([1, 2, 3, 4])
    expect([g['10105'], g['10106'], g['10107'], g['10108']]).toEqual([4, 3, 2, 1])
  })

  it('점수 없는 학생은 인원이 적은 모둠으로, 결과에 점수를 남기지 않는다', () => {
    const out = snakeGroups([
      { no: '1', name: 'a', score: 90 }, { no: '2', name: 'b', score: 80 }, { no: '3', name: 'c', score: 70 },
      { no: '4', name: 'd', score: null }
    ], 2)
    expect(out.find(s => s.no === '4').team).toBe(1) // 1모둠 1명(90), 2모둠 2명(80·70)
    expect(out.every(s => !('score' in s))).toBe(true)
  })

  it('본인 찾기: 학번 우선, 없으면 유일한 이름', () => {
    const members = { 10101: { no: '10101', name: '김가', team: 1 }, 'name:이나': { no: '', name: '이나', team: 2 } }
    expect(findMember(members, { no: '10101', name: '아무개' }).team).toBe(1)
    expect(findMember(members, { no: '', name: '이나' }).team).toBe(2)
    expect(findMember(members, { no: '99999', name: '없음' })).toBeNull()
  })
})

describe('설계 → 실험 개요 글', () => {
  it('단진자 설계를 학생이 읽는 문장으로', () => {
    const text = designOverviewText(pendulum())
    expect(text.split('\n')[0]).toBe('Ⅰ. 실험 개요')
    expect(text).toContain('· 실험: 단진자의 주기')
    expect(text).toContain('길이 0.5·0.7·0.9·1.1 m (모둠별로 나눠 맡음)')
    expect(text).toContain('초기각 10·30·45 ° (모든 모둠이 잼)')
    expect(text).toContain('· 재는 값: 10주기 시간 (s) — 조건마다 3회')
    expect(text).toContain('주기 T = t / N')
  })
})

describe('내보내기', () => {
  it('채운 행만, 상태 표시, 개인 정보 없음, CSV 수식 차단', () => {
    const d = pendulum()
    const plan = planRows(d)
    const saved = {
      't1-1': { values: { t: 16.8 }, updatedByName: '김가' },
      't1-2': { values: { t: 16.9 }, excluded: true },
      't1-3': { values: { t: 17.0 }, flag: true }
    }
    const table = buildExportTable(d, plan, saved)
    expect(table.rows).toHaveLength(3)
    expect(table.rows.map(r => r.status)).toEqual(['valid', 'excluded', 'check'])
    expect(table.rows[0]).toMatchObject({ row_id: 'T1-01', team: 1, trial: 1, L: 0.5, m: 50, θ: 10, N: 10, t: 16.8, T: 1.68, T2: 2.8224 })
    expect(JSON.stringify(table)).not.toContain('김가')
    expect(buildExportTable(d, plan, saved, { includeExcluded: false }).rows).toHaveLength(2)

    const csv = tableToCsv(table)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.slice(1).split('\r\n')[0]).toBe('row_id,team,trial,길이 (m) [L],질량 (g) [m],초기각 (°) [θ],잰 주기 수 (회) [N],10주기 시간 (s) [t],주기 (s) [T],주기의 제곱 (s²) [T2],status')
    expect(tableToCsv({ columns: [{ key: 'a', header: 'a' }], rows: [{ a: '=1+1' }] })).toContain("'=1+1")
  })
})

describe('Classroom 명단 연동', () => {
  it('이메일 해시: 대소문자·공백 무시, 이메일이 드러나지 않음', async () => {
    const { emailHash } = await import('./emailHash.js')
    const a = await emailHash(' Kim@School.kr ')
    expect(a).toBe(await emailHash('kim@school.kr'))
    expect(a).toMatch(/^[0-9a-f]{24}$/)
    expect(a).not.toContain('kim')
    expect(await emailHash('')).toBe('')
  })

  it('명단 합치기: 새 학생 추가, 기존 모둠 유지, 붙여넣은 항목 물려받기, 빠진 학생 표시', () => {
    const members = {
      'h:aaa': { no: '10101', name: '김가온', team: 3, emailHash: 'aaa', source: 'classroom' },
      'h:old': { no: '10199', name: '전학생', team: 2, emailHash: 'old', source: 'classroom' },
      10102: { no: '10102', name: '이나래', team: 5 }
    }
    const { members: next, added, missing } = mergeRosterMembers(members, [
      { emailHash: 'aaa', displayName: '10101 김가온' },
      { emailHash: 'bbb', displayName: '10102 이나래' },
      { emailHash: 'ccc', displayName: '박다솜(10103)' }
    ])
    expect(next['h:aaa'].team).toBe(3)
    expect(next['h:bbb']).toMatchObject({ no: '10102', name: '이나래', team: 5, emailHash: 'bbb' })
    expect(next['10102']).toBeUndefined()
    expect(next['h:ccc']).toMatchObject({ no: '10103', name: '박다솜', team: null })
    expect(next['h:old'].missing).toBe(true)
    expect(added).toBe(1)
    expect(missing).toBe(1)
  })

  it('본인 찾기: 이메일 해시가 학번보다 먼저', () => {
    const members = { 'h:x': { no: '10101', name: '김가온', team: 4, emailHash: 'x' }, 10101: { no: '10101', name: '다른', team: 1 } }
    expect(findMember(members, { emailHash: 'x', no: '10101', name: '' }).team).toBe(4)
  })

  it('성적으로 다시 나누기: 명단 학생과 맞추고, 못 맞춘 행은 따로', () => {
    const members = {
      'h:a': { no: '10101', name: '가', team: null }, 'h:b': { no: '10102', name: '나', team: null },
      'h:c': { no: '10103', name: '다', team: null }, 'h:d': { no: '10104', name: '라', team: null },
      'h:z': { no: '10199', name: '전학', team: 1, missing: true }
    }
    const rows = [{ no: '10101', name: '가', score: 60 }, { no: '10102', name: '나', score: 90 }, { no: '10103', name: '다', score: 80 }, { no: '10104', name: '라', score: 70 }, { no: '20101', name: '없음', score: 99 }]
    const { teams, unmatchedRows, matched } = regroupMembers(members, rows, 2, 'score')
    expect(matched).toBe(4)
    expect(unmatchedRows.map(r => r.no)).toEqual(['20101'])
    expect(teams).toEqual({ 'h:b': 1, 'h:c': 2, 'h:d': 2, 'h:a': 1 })
    expect('h:z' in teams).toBe(false)
    const byOrder = regroupMembers(members, [], 2, 'order').teams
    expect(byOrder).toEqual({ 'h:a': 1, 'h:b': 2, 'h:c': 1, 'h:d': 2 })
  })
})

describe('NEIS 반/번호 형식', () => {
  it('"1/16        양건우" (공백 여러 칸, 한 줄) — 학년을 주면 학번으로', () => {
    const rows = textToRows('반/번호        성명        중간고사\n1/16        양건우        87\n1/3        김하늘        92\n')
    expect(rows[1]).toEqual(['1/16', '양건우', '87'])
    expect(parseRosterRows(rows, { grade: 2 })).toEqual([
      { no: '20116', name: '양건우', cls: '1', classNo: '1/16', score: 87, team: null },
      { no: '20103', name: '김하늘', cls: '1', classNo: '1/3', score: 92, team: null }
    ])
  })

  it('학년이 없으면 학번은 비우고 반/번호만 — 이름으로 맞추게', () => {
    const r = parseRosterRows(textToRows('1/16        양건우\n1/17        오세린'))
    expect(r[0]).toMatchObject({ no: '', name: '양건우', classNo: '1/16', cls: '1' })
  })

  it('엑셀에서 복사해 "1/16  양건우"가 한 칸에 있어도', () => {
    const r = parseRosterRows(textToRows('번호\t점수\n1/16        양건우\t70'), { grade: 3 })
    expect(r[0]).toMatchObject({ no: '30116', name: '양건우', score: 70 })
  })

  it('명단에서 학년 짐작', () => {
    expect(guessGrade({ a: { no: '20101' }, b: { no: '20102' }, c: { no: '10101' }, d: { no: '' } })).toBe('2')
    expect(guessGrade({})).toBe('')
  })

  it('반/번호 → 학번으로 Classroom 명단과 맞추기', () => {
    const members = { 'h:a': { no: '20116', name: '양건우' }, 'h:b': { no: '20103', name: '김하늘' } }
    const rows = parseRosterRows(textToRows('1/16        양건우        87\n1/3        김하늘        92'), { grade: 2 })
    const { matched, unmatchedRows } = regroupMembers(members, rows, 2, 'score')
    expect(matched).toBe(2)
    expect(unmatchedRows).toEqual([])
  })
})

describe('모둠별 점수 평균(미리보기)', () => {
  it('점수 있는 학생만 평균, 모둠 간 차이', () => {
    const { stats, spread } = teamScoreStats([
      { team: 1, score: 90 }, { team: 1, score: 70 }, { team: 2, score: 85 }, { team: 2, score: null }, { team: null, score: 100 }
    ], 3)
    expect(stats).toEqual([{ team: 1, n: 2, avg: 80 }, { team: 2, n: 1, avg: 85 }, { team: 3, n: 0, avg: null }])
    expect(spread).toBe(5)
  })

  it('지그재그 편성은 모둠 평균 차이가 작다', () => {
    const students = Array.from({ length: 32 }, (_, i) => ({ no: String(10101 + i), name: `s${i}`, score: 100 - i * 2 }))
    const score = Object.fromEntries(students.map(s => [s.no, s.score]))
    const list = snakeGroups(students, 8).map(s => ({ team: s.team, score: score[s.no] }))
    expect(teamScoreStats(list, 8).spread).toBe(0)
  })
})

describe('상위권 1명씩 + 평균 균형 편성', () => {
  const students = Array.from({ length: 30 }, (_, i) => ({ no: String(10101 + i), name: `s${i}`, score: Math.round(100 - i * 1.7 + ((i * 37) % 11)) }))
  const score = Object.fromEntries(students.map(s => [s.no, s.score]))
  const ranked = [...students].sort((a, b) => b.score - a.score)

  it('상위 8명은 모둠마다 한 명씩', () => {
    const out = balancedGroups(students, 8, { seed: 7 })
    const team = Object.fromEntries(out.map(s => [s.no, s.team]))
    const topTeams = ranked.slice(0, 8).map(s => team[s.no])
    expect(new Set(topTeams).size).toBe(8)
  })

  it('인원 차이 최대 1명, 평균 차이가 지그재그 이하로 작다', () => {
    const out = balancedGroups(students, 8, { seed: 7 })
    const sizes = Array(8).fill(0)
    out.forEach(s => { sizes[s.team - 1] += 1 })
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
    const bal = teamScoreStats(out.map(s => ({ team: s.team, score: score[s.no] })), 8).spread
    const zig = teamScoreStats(snakeGroups(students, 8).map(s => ({ team: s.team, score: score[s.no] })), 8).spread
    expect(bal).toBeLessThanOrEqual(zig + 1e-9)
    expect(bal).toBeLessThan(3)
  })

  it('같은 시드는 같은 결과, 다른 시드는 다른 조합', () => {
    const a = balancedGroups(students, 8, { seed: 1 }).map(s => s.team).join()
    expect(balancedGroups(students, 8, { seed: 1 }).map(s => s.team).join()).toBe(a)
    const others = [2, 3, 4, 5].map(seed => balancedGroups(students, 8, { seed }).map(s => s.team).join())
    expect(others.some(o => o !== a)).toBe(true)
  })

  it('점수 없는 학생은 인원이 적은 모둠으로, 결과에 점수 없음', () => {
    const out = balancedGroups([...students.slice(0, 15), { no: '99999', name: '전입', score: null }], 4, { seed: 3 })
    const sizes = Array(4).fill(0)
    out.forEach(s => { sizes[s.team - 1] += 1 })
    expect(Math.max(...sizes) - Math.min(...sizes)).toBe(0)
    expect(out.every(s => !('score' in s))).toBe(true)
  })

  it('명단에 맞춰 다시 나누기에서도 쓸 수 있다', () => {
    const members = Object.fromEntries(students.slice(0, 16).map(s => [`h:${s.no}`, { no: s.no, name: s.name }]))
    const rows = students.slice(0, 16).map(s => ({ no: s.no, name: s.name, score: s.score }))
    const { teams } = regroupMembers(members, rows, 4, 'balanced', { seed: 9 })
    expect(Object.values(teams).every(t => t >= 1 && t <= 4)).toBe(true)
    const top4 = [...rows].sort((a, b) => b.score - a.score).slice(0, 4).map(r => teams[`h:${r.no}`])
    expect(new Set(top4).size).toBe(4)
  })
})

describe('모둠별로 나누기(편성표 인쇄)', () => {
  it('모둠·모둠 없음·명단에 없음으로 나누고 학번 순으로 정렬', () => {
    const r = groupMembersByTeam({
      a: { no: '10110', name: '나', team: 2 },
      b: { no: '10102', name: '가', team: 2 },
      c: { no: '10103', name: '다', team: null },
      d: { no: '10104', name: '라', team: 1, missing: true },
      e: { no: '10105', name: '마', team: 9 }
    }, 3)
    expect(r.teams.map(t => t.map(m => m.name))).toEqual([[], ['가', '나'], []])
    expect(r.none.map(m => m.name)).toEqual(['다', '마'])
    expect(r.missing.map(m => m.key)).toEqual(['d'])
  })
})

describe('applyTeamsFrom — 다른 배정의 모둠 편성 옮기기', () => {
  it('같은 학생(해시 키·학번)은 그 모둠으로, 나머지는 모둠 없음, 명단에 없는 학생은 그대로', async () => {
    const { applyTeamsFrom } = await import('./dataCollection.js')
    const mine = {
      'h:aa': { no: '10101', name: '가', emailHash: 'aa', team: 2 },
      'h:bb': { no: '10102', name: '나', emailHash: 'bb', team: null },
      'h:cc': { no: '10103', name: '다', emailHash: 'cc', team: 1 }, // 원본에 없음(새로 온 학생)
      '10104': { no: '10104', name: '라', team: null }, // 직접 넣은 학생 — 학번으로
      'h:dd': { no: '10105', name: '마', emailHash: 'dd', team: 3, missing: true }
    }
    const src = {
      'h:aa': { no: '10101', team: 5 },
      'h:bb': { no: '10102', team: 1 },
      'h:zz': { no: '10104', team: 4 },
      'h:dd': { no: '10105', team: 2 }
    }
    const r = applyTeamsFrom(mine, src)
    expect(r.members['h:aa'].team).toBe(5)
    expect(r.members['h:bb'].team).toBe(1)
    expect(r.members['h:cc'].team).toBe(null)
    expect(r.members['10104'].team).toBe(4)
    expect(r.members['h:dd']).toEqual(mine['h:dd'])
    expect([r.matched, r.unmatched, r.maxTeam]).toEqual([3, 1, 5])
  })
})

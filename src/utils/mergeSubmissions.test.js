// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { buildMerge, buildUnmerge, defaultPick, mergeUnits } from './mergeSubmissions.js'

const template = { sections: [{ id: 'a', heading: '가설', maxScore: 3 }, { id: 'b', heading: '해석', maxScore: 2 }, { id: 'd', type: 'dataset' }] }
const school = { id: 'x__s', status: 'draft', charCount: 3, totalScore: 2, sections: { a: { text: '<p>짧음</p>', charCount: 2, score: 2 }, b: { text: '', charCount: 0 } } }
const personal = { id: 'x__p', studentEmail: 'me@gmail.com', status: 'submitted', submittedAt: 't1', sections: { a: { text: '<p>짧</p>', charCount: 1, score: 1 }, b: { text: '<p>개인 계정 해석</p>', charCount: 8, score: 2 } } }

describe('두 계정 답안 합치기', () => {
  it('자동 삽입 문항은 고르지 않고, 기본은 더 긴 답', () => {
    expect(mergeUnits(template, true).map(u => u.id)).toEqual(['a', 'b'])
    expect(defaultPick(school, personal, 'a')).toBe('school')
    expect(defaultPick(school, personal, 'b')).toBe('personal')
  })

  it('고른 문항만 개인 답으로 바꾸고 점수는 지우며, 개인으로만 냈으면 제출로 바꾼다', () => {
    const units = mergeUnits(template, true)
    const { set, changed } = buildMerge({ units, picks: { a: 'school', b: 'personal' }, school, personal, scoreSectionIds: ['a', 'b'], now: 'n' })
    expect(changed).toBe(1)
    expect(set['sections.b']).toEqual({ text: '<p>개인 계정 해석</p>', charCount: 8 })
    expect(set['sections.a']).toBeUndefined()
    expect(set.charCount).toBe(10)
    expect(set.totalScore).toBe(2)
    expect(set.status).toBe('submitted')
    expect(set.submittedAt).toBe('t1')
    expect(set.mergeBackup.sections).toEqual({ b: { text: '', charCount: 0 } })
  })

  it('되돌리면 원래 값으로, 원래 없던 값은 지운다', () => {
    const { set } = buildMerge({ units: mergeUnits(template, true), picks: { b: 'personal' }, school: { ...school, sections: { a: school.sections.a } }, personal, scoreSectionIds: ['a', 'b'], now: 'n' })
    const back = buildUnmerge(set.mergeBackup)
    expect(back.del).toEqual(expect.arrayContaining(['mergeBackup', 'sections.b', 'submittedAt']))
    expect(back.set).toEqual({ charCount: 3, totalScore: 2, status: 'draft' })
  })

  it('한 칸 논술은 답안 전체를 바꾼다', () => {
    const { set } = buildMerge({ units: mergeUnits(null, false), picks: { __text: 'personal' }, school: { id: 's', status: 'submitted', text: 'A', charCount: 1 }, personal: { id: 'p', status: 'submitted', text: 'BBB', charCount: 3 }, now: 'n' })
    expect(set).toMatchObject({ text: 'BBB', charCount: 3, aiFlags: null })
    expect(set.status).toBeUndefined()
    expect(buildUnmerge(set.mergeBackup)).toEqual({ set: { text: 'A', charCount: 1 }, del: ['mergeBackup', 'aiFlags'] })
  })
})

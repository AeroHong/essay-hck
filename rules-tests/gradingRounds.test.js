import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { addDoc, collection, doc, getDocs, setDoc } from 'firebase/firestore'

// 채점 회차 보관본(essayRubrics/{배정}/rounds) — 학생 점수가 있어 그 배정을 만든 교사만
let env
const T1 = 'teacher1'
const T2 = 'teacher2'
const S = 'student1'

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-essay', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(async () => { await env?.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', T1), { role: 'teacher' })
    await setDoc(doc(db, 'users', T2), { role: 'teacher' })
    await setDoc(doc(db, 'users', S), { role: 'student' })
    await setDoc(doc(db, 'essayAssignments', 'a1'), { createdBy: T1 })
    await setDoc(doc(db, 'essayRubrics', 'a1', 'rounds', 'r1'), { n: 1, scores: {} })
  })
})
const rounds = uid => collection(env.authenticatedContext(uid).firestore(), 'essayRubrics', 'a1', 'rounds')

describe('채점 회차', () => {
  it('배정을 만든 교사만 읽고 쓴다', async () => {
    await assertSucceeds(getDocs(rounds(T1)))
    await assertSucceeds(addDoc(rounds(T1), { n: 2, scores: {} }))
    await assertFails(getDocs(rounds(T2)))
    await assertFails(addDoc(rounds(T2), { n: 2 }))
    await assertFails(getDocs(rounds(S)))
    await assertFails(addDoc(rounds(S), { n: 2 }))
  })
})

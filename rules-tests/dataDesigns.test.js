import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc } from 'firebase/firestore'

// 내 실험 설계(essayDataDesigns) 규칙 — firestore.rules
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
    await setDoc(doc(db, 'essayDataDesigns', 'd1'), { title: '단진자', design: {}, createdBy: T1 })
  })
})
const as = uid => env.authenticatedContext(uid).firestore()

describe('내 실험 설계', () => {
  it('만든 교사만 읽고 목록을 본다', async () => {
    await assertSucceeds(getDoc(doc(as(T1), 'essayDataDesigns', 'd1')))
    await assertSucceeds(getDocs(query(collection(as(T1), 'essayDataDesigns'), where('createdBy', '==', T1))))
    await assertFails(getDoc(doc(as(T2), 'essayDataDesigns', 'd1')))
    await assertFails(getDoc(doc(as(S), 'essayDataDesigns', 'd1')))
    await assertFails(getDocs(collection(as(T2), 'essayDataDesigns')))
  })

  it('교사만 자기 이름으로 만든다', async () => {
    await assertSucceeds(addDoc(collection(as(T2), 'essayDataDesigns'), { title: 'x', design: {}, createdBy: T2 }))
    await assertFails(addDoc(collection(as(T2), 'essayDataDesigns'), { title: 'x', design: {}, createdBy: T1 }))
    await assertFails(addDoc(collection(as(S), 'essayDataDesigns'), { title: 'x', design: {}, createdBy: S }))
  })

  it('남의 설계는 못 고치고 못 지운다, 주인을 바꿀 수도 없다', async () => {
    await assertSucceeds(updateDoc(doc(as(T1), 'essayDataDesigns', 'd1'), { title: '단진자 v2' }))
    await assertFails(updateDoc(doc(as(T1), 'essayDataDesigns', 'd1'), { createdBy: T2 }))
    await assertFails(updateDoc(doc(as(T2), 'essayDataDesigns', 'd1'), { title: '탈취' }))
    await assertFails(deleteDoc(doc(as(T2), 'essayDataDesigns', 'd1')))
    await assertSucceeds(deleteDoc(doc(as(T1), 'essayDataDesigns', 'd1')))
  })
})

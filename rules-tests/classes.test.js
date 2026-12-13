import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'

// 반(essayClasses) — 학생 이메일이 든 명단이라 만든 교사만 읽고 쓴다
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
    await setDoc(doc(db, 'essayClasses', 'c1'), { teacherUid: T1, name: 'A반', members: { 'a@s.kr': { name: '가' } } })
  })
})
const db = uid => env.authenticatedContext(uid).firestore()
const cls = (uid, id) => doc(db(uid), 'essayClasses', id)

describe('반', () => {
  it('만든 교사만 읽고, 목록은 본인 것만 조회한다', async () => {
    await assertSucceeds(getDoc(cls(T1, 'c1')))
    await assertFails(getDoc(cls(T2, 'c1')))
    await assertFails(getDoc(cls(S, 'c1')))
    await assertSucceeds(getDocs(query(collection(db(T1), 'essayClasses'), where('teacherUid', '==', T1))))
    await assertFails(getDocs(collection(db(T2), 'essayClasses')))
  })
  it('교사가 본인 이름으로만 만든다', async () => {
    await assertSucceeds(setDoc(cls(T2, 'c2'), { teacherUid: T2, name: 'B반' }))
    await assertFails(setDoc(cls(T2, 'c3'), { teacherUid: T1, name: 'B반' }))
    await assertFails(setDoc(cls(S, 'c4'), { teacherUid: S, name: 'B반' }))
  })
  it('주인만 고치고 지우며, 주인을 바꿀 수 없다', async () => {
    await assertSucceeds(updateDoc(cls(T1, 'c1'), { name: 'A분반' }))
    await assertFails(updateDoc(cls(T1, 'c1'), { teacherUid: T2 }))
    await assertFails(updateDoc(cls(T2, 'c1'), { name: 'x' }))
    await assertFails(deleteDoc(cls(T2, 'c1')))
    await assertSucceeds(deleteDoc(cls(T1, 'c1')))
  })
})

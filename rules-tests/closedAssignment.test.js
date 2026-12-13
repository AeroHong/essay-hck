import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { addDoc, collection, deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore'

// 마감한 배정(essayAssignments.status == 'closed')의 학생 답안 — firestore.rules essaySubmissions
let env
const T = 'teacher1'
const S = 'student1'
const S2 = 'student2'

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-essay', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(async () => { await env?.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', T), { role: 'teacher' })
    await setDoc(doc(db, 'users', S), { role: 'student' })
    await setDoc(doc(db, 'users', S2), { role: 'student' })
    await setDoc(doc(db, 'essayAssignments', 'open'), { createdBy: T, status: 'open' })
    await setDoc(doc(db, 'essayAssignments', 'closed'), { createdBy: T, status: 'closed' })
    await setDoc(doc(db, 'essaySubmissions', `closed__${S}`), { assignmentId: 'closed', studentUid: S, teacherUid: T, status: 'draft', text: '' })
    await setDoc(doc(db, 'essaySubmissions', `open__${S}`), { assignmentId: 'open', studentUid: S, teacherUid: T, status: 'draft', text: '' })
  })
})
const sub = (uid, id) => doc(env.authenticatedContext(uid).firestore(), 'essaySubmissions', id)
const fresh = (aid, uid) => ({ assignmentId: aid, studentUid: uid, teacherUid: T, status: 'draft', text: '' })

describe('마감한 배정', () => {
  it('학생은 마감한 배정에 새 답안을 만들 수 없고, 열린 배정에는 만든다', async () => {
    await assertFails(setDoc(sub(S2, `closed__${S2}`), fresh('closed', S2)))
    await assertSucceeds(setDoc(sub(S2, `open__${S2}`), fresh('open', S2)))
  })

  it('학생은 마감한 배정의 작성 중 답안을 고칠 수 없다', async () => {
    await assertFails(updateDoc(sub(S, `closed__${S}`), { text: '늦게 씀' }))
  })
  it('학생은 마감한 배정의 답안을 제출할 수 없다', async () => {
    await assertFails(updateDoc(sub(S, `closed__${S}`), { status: 'submitted' }))
  })
  it('열린 배정은 고칠 수 있다', async () => {
    await assertSucceeds(updateDoc(sub(S, `open__${S}`), { text: '씀' }))
  })

  it('학생은 자기 답안을 지울 수 없다', async () => {
    await assertFails(deleteDoc(sub(S, `open__${S}`)))
  })

  it('작성 기록은 제출 전까지 본인만 남긴다', async () => {
    const logs = uid => collection(env.authenticatedContext(uid).firestore(), 'essaySubmissions', `open__${S}`, 'inputLogs')
    await assertSucceeds(addDoc(logs(S), { events: [] }))
    await assertFails(addDoc(logs(S2), { events: [] }))
  })

  it('교사는 마감한 배정의 답안도 채점·처리할 수 있다', async () => {
    await assertSucceeds(updateDoc(sub(T, `closed__${S}`), { 'sections.s1.score': 3, status: 'submitted' }))
  })
})

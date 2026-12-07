import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'

// 소리 측정기 측정값 임시 저장(essaySoundDrafts) 규칙 — firestore.rules
let env
const TEACHER = 'teacher1'
const OTHER_TEACHER = 'teacher2'
const STUDENT = 'student1'
const STUDENT2 = 'student2'

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-essay',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  })
})
afterAll(async () => { await env?.cleanup() })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', TEACHER), { role: 'teacher' })
    await setDoc(doc(db, 'users', OTHER_TEACHER), { role: 'teacher' })
    await setDoc(doc(db, 'users', STUDENT), { role: 'student' })
    await setDoc(doc(db, 'users', STUDENT2), { role: 'student' })
    await setDoc(doc(db, 'essayAssignments', 'a1'), { createdBy: TEACHER, status: 'open' })
  })
})

const as = uid => env.authenticatedContext(uid).firestore()
const draft = (uid, extra = {}) => ({
  assignmentId: 'a1', uid, teacherUid: TEACHER,
  runs: [{ id: 1, name: '1회', color: '#4a9eff', visible: true, t: [0, 0.02], f: [287.1, 288], db: [-20.5, -21] }],
  peaks: [{ runId: 1, f: 287.1, db: -20.5, n: '1' }], updatedAt: serverTimestamp(), ...extra
})
const ref = (db, uid = STUDENT) => doc(db, 'essaySoundDrafts', `a1__${uid}`)

describe('소리 측정값 임시 저장', () => {
  it('본인 문서를 쓰고 다시 읽는다 — 처음엔 없는 문서도 확인할 수 있다', async () => {
    await assertSucceeds(getDoc(ref(as(STUDENT))))
    await assertSucceeds(setDoc(ref(as(STUDENT)), draft(STUDENT)))
    await assertSucceeds(setDoc(ref(as(STUDENT)), draft(STUDENT, { runs: [] })))
    await assertSucceeds(getDoc(ref(as(STUDENT))))
  })

  it('남의 문서는 못 쓰고 못 읽는다', async () => {
    await assertFails(setDoc(ref(as(STUDENT2)), draft(STUDENT)))
    await assertFails(setDoc(ref(as(STUDENT2), STUDENT2), draft(STUDENT)))
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(ref(ctx.firestore()), draft(STUDENT)) })
    await assertFails(getDoc(ref(as(STUDENT2))))
    await assertFails(getDoc(ref(as(OTHER_TEACHER))))
  })

  it('교사를 위조할 수 없고, 배정 교사는 읽고 지울 수 있다', async () => {
    await assertFails(setDoc(ref(as(STUDENT)), draft(STUDENT, { teacherUid: OTHER_TEACHER })))
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(ref(ctx.firestore()), draft(STUDENT)) })
    await assertSucceeds(getDoc(ref(as(TEACHER))))
    await assertSucceeds(deleteDoc(ref(as(TEACHER))))
  })

  it('비로그인은 못 읽는다', async () => {
    await assertFails(getDoc(ref(env.unauthenticatedContext().firestore())))
  })
})

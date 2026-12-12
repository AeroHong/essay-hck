import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore'

// 채점 기준(essayRubrics) 규칙 — firestore.rules. 기준은 모범답안이나 같아서 학생이 읽으면 안 된다.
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
    await setDoc(doc(db, 'essayAssignments', 'a2'), { createdBy: T1 })
    await setDoc(doc(db, 'essayRubrics', 'a1'), { teacherUid: T1, sections: {} })
  })
})
const rubric = (uid, id) => doc(env.authenticatedContext(uid).firestore(), 'essayRubrics', id)

describe('채점 기준', () => {
  it('학생과 다른 교사는 읽지 못한다', async () => {
    await assertSucceeds(getDoc(rubric(T1, 'a1')))
    await assertFails(getDoc(rubric(S, 'a1')))
    await assertFails(getDoc(rubric(T2, 'a1')))
  })

  it('아직 없는 기준도 교사는 조회할 수 있다(채점 화면 첫 접속)', async () => {
    await assertSucceeds(getDoc(rubric(T1, 'a2')))
    await assertFails(getDoc(rubric(S, 'a2')))
  })

  it('그 배정을 만든 교사만 만든다', async () => {
    await assertFails(setDoc(rubric(T2, 'a2'), { teacherUid: T2, sections: {} }))
    await assertFails(setDoc(rubric(S, 'a2'), { teacherUid: S, sections: {} }))
    await assertSucceeds(setDoc(rubric(T1, 'a2'), { teacherUid: T1, sections: {} }, { merge: true }))
  })

  it('주인만 고치고 지우며, 주인을 바꿀 수 없다', async () => {
    await assertSucceeds(updateDoc(rubric(T1, 'a1'), { sections: { s1: { mode: 'ox' } } }))
    await assertFails(updateDoc(rubric(T1, 'a1'), { teacherUid: T2 }))
    await assertFails(updateDoc(rubric(T2, 'a1'), { sections: {} }))
    await assertFails(updateDoc(rubric(S, 'a1'), { sections: {} }))
    await assertFails(deleteDoc(rubric(T2, 'a1')))
    await assertSucceeds(deleteDoc(rubric(T1, 'a1')))
  })
})

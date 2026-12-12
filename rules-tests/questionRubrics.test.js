import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'

// 문항 세트의 모범답안·채점 기준(questionRubrics) 규칙 — 시험 전부터 저장돼 있으므로 학생이 절대 읽으면 안 된다.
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
    await setDoc(doc(db, 'reportTemplates', 't1'), { createdBy: T1 })
    await setDoc(doc(db, 'reportTemplates', 't2'), { createdBy: T1 })
    await setDoc(doc(db, 'questionRubrics', 't1'), { teacherUid: T1, sections: { s1: { aiNote: '모범답안' } } })
  })
})
const dbOf = uid => env.authenticatedContext(uid).firestore()
const rubric = (uid, id) => doc(dbOf(uid), 'questionRubrics', id)

describe('문항 세트의 모범답안·채점 기준', () => {
  it('만든 교사만 읽고, 학생·다른 교사·비로그인은 읽지 못한다', async () => {
    await assertSucceeds(getDoc(rubric(T1, 't1')))
    await assertFails(getDoc(rubric(S, 't1')))
    await assertFails(getDoc(rubric(T2, 't1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'questionRubrics', 't1')))
    for (const uid of [S, T1, T2]) await assertFails(getDocs(collection(dbOf(uid), 'questionRubrics')))
  })

  it('아직 없는 기준도 교사는 조회할 수 있다', async () => {
    await assertSucceeds(getDoc(rubric(T1, 't2')))
    await assertFails(getDoc(rubric(S, 't2')))
  })

  it('그 문항 세트를 만든 교사만 쓰고, 주인을 바꿀 수 없다', async () => {
    await assertSucceeds(setDoc(rubric(T1, 't2'), { teacherUid: T1, sections: {} }))
    await assertSucceeds(setDoc(rubric(T1, 't1'), { teacherUid: T1, sections: {} }))
    await assertFails(setDoc(rubric(T1, 't1'), { teacherUid: T2, sections: {} }))
    for (const uid of [T2, S]) {
      await assertFails(setDoc(rubric(uid, 't1'), { teacherUid: uid, sections: {} }))
      await assertFails(deleteDoc(rubric(uid, 't1')))
    }
  })

  it('다른 교사의 문항 세트에 기준을 새로 만들 수 없다', async () => {
    await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'questionRubrics', 't1')))
    await assertFails(setDoc(rubric(T2, 't1'), { teacherUid: T2, sections: {} }))
    await assertFails(setDoc(rubric(S, 't1'), { teacherUid: S, sections: {} }))
  })

  it('만든 교사는 지울 수 있다(기준이 없었어도)', async () => {
    await assertSucceeds(deleteDoc(rubric(T1, 't1')))
    await assertSucceeds(deleteDoc(rubric(T1, 't2')))
  })
})

import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'

// 모둠 실험 결과(essayTeamResults) 규칙 — firestore.rules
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
    await setDoc(doc(db, 'essayAssignments', 'a2'), { createdBy: TEACHER, status: 'open' })
    await setDoc(doc(db, 'essayDataSets', 'set1'), { assignmentId: 'a1', teacherUid: TEACHER, label: '1반', members: {}, status: 'collecting' })
    await setDoc(doc(db, 'essayDataSets', 'setB'), { assignmentId: 'a2', teacherUid: TEACHER, label: '2반', members: {}, status: 'collecting' })
  })
})

const as = uid => env.authenticatedContext(uid).firestore()
const result = (uid, extra = {}) => ({
  assignmentId: 'a1', setId: 'set1', team: 3, setLabel: '1반', teacherUid: TEACHER,
  tool: 'sound-lab', mode: 'resonance', pngUrl: 'https://x/y.png', runs: [], peaks: [{ f: 287, db: -20, n: 1, run: '1회' }],
  submittedBy: uid, submittedByName: '10101 김가온', updatedAt: serverTimestamp(), ...extra
})
const ref = (db, id = 'a1__set1__3') => doc(db, 'essayTeamResults', id)

describe('모둠 실험 결과', () => {
  it('학생이 자기 이름으로 내고, 같은 모둠의 다른 학생이 다시 낼 수 있다', async () => {
    await assertSucceeds(setDoc(ref(as(STUDENT)), result(STUDENT)))
    await assertSucceeds(setDoc(ref(as(STUDENT2)), result(STUDENT2)))
    await assertSucceeds(getDoc(ref(as(STUDENT))))
  })

  it('제출자를 남이라고 쓰거나 이메일을 넣으면 거절', async () => {
    await assertFails(setDoc(ref(as(STUDENT)), result(STUDENT2)))
    await assertFails(setDoc(ref(as(STUDENT)), result(STUDENT, { studentEmail: 'a@b.c' })))
  })

  it('문서 ID·반·교사가 맞지 않으면 거절', async () => {
    await assertFails(setDoc(ref(as(STUDENT), 'a1__set1__4'), result(STUDENT)))
    await assertFails(setDoc(ref(as(STUDENT), 'a1__setB__3'), result(STUDENT, { setId: 'setB' }))) // 다른 배정의 반
    await assertFails(setDoc(ref(as(STUDENT)), result(STUDENT, { teacherUid: OTHER_TEACHER })))
    await assertFails(setDoc(ref(as(STUDENT), 'a1__set1__3.5'), result(STUDENT, { team: 3.5 })))
  })

  it('수집 마감·배정 마감이면 잠긴다', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await updateDoc(doc(ctx.firestore(), 'essayDataSets', 'set1'), { status: 'locked' })
    })
    await assertFails(setDoc(ref(as(STUDENT)), result(STUDENT)))
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore()
      await updateDoc(doc(db, 'essayDataSets', 'set1'), { status: 'collecting' })
      await updateDoc(doc(db, 'essayAssignments', 'a1'), { status: 'closed' })
    })
    await assertFails(setDoc(ref(as(STUDENT)), result(STUDENT)))
  })

  it('교사는 자기 배정 결과를 지울 수 있고, 학생·다른 교사는 못 지운다', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(ref(ctx.firestore()), result(STUDENT))
    })
    await assertFails(deleteDoc(ref(as(STUDENT))))
    await assertFails(deleteDoc(ref(as(OTHER_TEACHER))))
    await assertSucceeds(deleteDoc(ref(as(TEACHER))))
  })

  it('비로그인은 못 읽는다', async () => {
    await assertFails(getDoc(ref(env.unauthenticatedContext().firestore())))
  })
})

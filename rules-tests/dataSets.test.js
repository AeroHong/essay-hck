import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, query, where, serverTimestamp, addDoc } from 'firebase/firestore'

// 공동 데이터 수집(essayDataSets) 규칙 — firestore.rules
let env
const TEACHER = 'teacher1'
const OTHER_TEACHER = 'teacher2'
const STUDENT = 'student1'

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
    await setDoc(doc(db, 'essayAssignments', 'a1'), { createdBy: TEACHER, status: 'open' })
    await setDoc(doc(db, 'essayDataSets', 'set1'), { assignmentId: 'a1', teacherUid: TEACHER, label: '1반', members: {}, status: 'collecting' })
  })
})

const as = uid => env.authenticatedContext(uid).firestore()
const row = (uid, extra = {}) => ({
  team: 1, seq: 1, trial: 1, cond: { L: 0.5 }, values: { t: 16.8 }, flag: false,
  updatedBy: uid, updatedByName: '10101 김가', updatedAt: serverTimestamp(), ...extra
})
const rowRef = (db, id = 't1-1') => doc(db, 'essayDataSets', 'set1', 'rows', id)

describe('데이터 세트 문서', () => {
  it('로그인한 사람은 읽을 수 있고, 비로그인은 못 읽는다', async () => {
    await assertSucceeds(getDoc(doc(as(STUDENT), 'essayDataSets', 'set1')))
    await assertSucceeds(getDocs(query(collection(as(STUDENT), 'essayDataSets'), where('assignmentId', '==', 'a1'))))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'essayDataSets', 'set1')))
  })

  it('배정 주인 교사만 만든다', async () => {
    const data = { assignmentId: 'a1', teacherUid: TEACHER, label: '2반', members: {}, status: 'collecting' }
    await assertSucceeds(addDoc(collection(as(TEACHER), 'essayDataSets'), data))
    await assertFails(addDoc(collection(as(OTHER_TEACHER), 'essayDataSets'), { ...data, teacherUid: OTHER_TEACHER }))
    await assertFails(addDoc(collection(as(STUDENT), 'essayDataSets'), { ...data, teacherUid: STUDENT }))
  })

  it('학생은 모둠 명단·상태를 못 바꾼다', async () => {
    await assertFails(updateDoc(doc(as(STUDENT), 'essayDataSets', 'set1'), { members: { x: { team: 1 } } }))
    await assertFails(updateDoc(doc(as(STUDENT), 'essayDataSets', 'set1'), { status: 'collecting' }))
    await assertSucceeds(updateDoc(doc(as(TEACHER), 'essayDataSets', 'set1'), { status: 'locked' }))
    await assertFails(updateDoc(doc(as(OTHER_TEACHER), 'essayDataSets', 'set1'), { status: 'collecting' }))
  })
})

describe('측정 행 — 학생', () => {
  it('수집 중이면 저장·수정할 수 있다', async () => {
    const db = as(STUDENT)
    await assertSucceeds(setDoc(rowRef(db), row(STUDENT)))
    await assertSucceeds(setDoc(rowRef(db), { values: { t: 17.0 }, updatedBy: STUDENT, updatedByName: '김가', updatedAt: serverTimestamp() }, { merge: true }))
  })

  it('입력자를 남으로 적거나 시각을 위조하면 거절', async () => {
    await assertFails(setDoc(rowRef(as(STUDENT)), row('someoneElse')))
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT, { updatedAt: new Date(2000, 0, 1) })))
  })

  it('허용되지 않은 필드·행 번호·자료형을 거절', async () => {
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT, { score: 100 })))
    await assertFails(setDoc(rowRef(as(STUDENT), 'hack'), row(STUDENT)))
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT, { values: 'x' })))
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT, { team: '1' })))
  })

  it('분석 제외는 학생이 만들거나 바꿀 수 없다', async () => {
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT, { excluded: true, excludeReason: '' })))
  })

  it('교사가 제외한 행: 학생이 값은 고쳐도 제외는 못 푼다', async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(rowRef(ctx.firestore()), row(TEACHER, { excluded: true, excludeReason: '타이머 실수', updatedAt: new Date() })))
    // 값만 고치는 저장(merge)은 되고, 제외 해제는 안 된다
    await assertSucceeds(setDoc(rowRef(as(STUDENT)), { values: { t: 17.1 }, updatedBy: STUDENT, updatedByName: '김가', updatedAt: serverTimestamp() }, { merge: true }))
    await assertFails(setDoc(rowRef(as(STUDENT)), { excluded: false, updatedBy: STUDENT, updatedByName: '김가', updatedAt: serverTimestamp() }, { merge: true }))
  })

  it('수집 마감 뒤에는 못 쓴다', async () => {
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'essayDataSets', 'set1'), { status: 'locked' }))
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT)))
  })

  it('배정이 마감되면 못 쓴다', async () => {
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'essayAssignments', 'a1'), { status: 'closed' }))
    await assertFails(setDoc(rowRef(as(STUDENT)), row(STUDENT)))
  })

  it('학생은 행을 지울 수 없다', async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(rowRef(ctx.firestore()), row(STUDENT, { updatedAt: new Date() })))
    await assertFails(deleteDoc(rowRef(as(STUDENT))))
  })
})

describe('측정 행 — 교사', () => {
  it('담당 교사는 마감 뒤에도 제외 지정·수정할 수 있고, 다른 교사는 못 한다', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore() // 컨텍스트마다 firestore()는 한 번만 부른다
      await setDoc(rowRef(db), row(STUDENT, { updatedAt: new Date() }))
      await updateDoc(doc(db, 'essayDataSets', 'set1'), { status: 'locked' })
    })
    await assertSucceeds(updateDoc(rowRef(as(TEACHER)), { excluded: true, excludeReason: '반응 시간' }))
    await assertFails(updateDoc(rowRef(as(OTHER_TEACHER)), { excluded: false, excludeReason: '' }))
    await assertSucceeds(deleteDoc(rowRef(as(TEACHER))))
  })
})

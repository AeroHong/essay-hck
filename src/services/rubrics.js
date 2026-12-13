// 채점 기준 — sections[문항 id] = { mode, criteria, levels, aiNote } (utils/grading.js normalizeRubric).
//   questionRubrics/{문항 세트 id}  문항을 만들 때 적은 기본 기준·모범답안. 이 세트를 쓰는 모든 배정에 적용된다.
//   essayRubrics/{배정 id}          채점 화면에서 이 배정만 다르게 고친 문항. 있으면 기본 기준 대신 쓴다.
// 문항 세트 문서(reportTemplates)는 학생도 읽을 수 있어서 기준을 거기 두지 않는다(firestore.rules 참고).
import { deleteDoc, deleteField, doc, getDoc, increment, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { auth, db } from '../firebase.js'
import { isFilledRubric } from '../utils/grading.js'
import { listAssignments } from './essay.js'

/**
 * @param {string} assignmentId
 * @param {function(Object<string, object>, number): void} callback 문항 id → 이 배정에서 고친 기준(없으면 빈 객체), 지금 채점 회차(services/gradingRounds.js)
 * @param {function(Error): void} [onError]
 * @returns {function} unsubscribe
 */
export function subscribeRubrics(assignmentId, callback, onError) {
  return onSnapshot(doc(db, 'essayRubrics', assignmentId), snap => {
    callback(snap.data()?.sections || {}, Number(snap.data()?.round) || 1)
  }, err => {
    console.error('채점 기준 구독 실패:', err)
    onError?.(err)
  })
}

/** 문항 하나의 기준을 이 배정에만 저장(다른 문항 기준은 그대로) */
export async function saveRubric(assignment, sectionId, rubric) {
  await setDoc(doc(db, 'essayRubrics', assignment.id), {
    teacherUid: assignment.createdBy,
    sections: { [sectionId]: rubric },
    updatedAt: serverTimestamp()
  }, { merge: true })
}

/**
 * 들어온 적 없는(미참여) 학생의 점수 — 제출물이 없어 명단 이메일로 적는다. 배정 문서는 학생도 읽을 수 있어서
 * 교사만 읽는 essayRubrics/{배정 id}의 absentScores에 둔다.
 * @param {function({scores:Object<string, number>, mails:Object<string, number>}): void} callback 이메일 → 점수, 이메일 → 결과 메일을 보낸 횟수
 * @returns {function} unsubscribe
 */
export function subscribeAbsentScores(assignmentId, callback) {
  return onSnapshot(doc(db, 'essayRubrics', assignmentId), snap => callback({ scores: snap.data()?.absentScores || {}, mails: snap.data()?.absentMails || {} }), err => console.error('미참여 점수 구독 실패:', err))
}

/** 미참여 학생에게 결과 메일을 보냈다고 적는다 */
export async function recordAbsentMail(assignment, email) {
  await setDoc(doc(db, 'essayRubrics', assignment.id), {
    teacherUid: assignment.createdBy,
    absentMails: { [email]: increment(1) },
    updatedAt: serverTimestamp()
  }, { merge: true })
}

/** 미참여 학생 여럿에게 같은 점수를 준다. score가 null이면 지운다 */
export async function saveAbsentScores(assignment, emails, score) {
  await setDoc(doc(db, 'essayRubrics', assignment.id), {
    teacherUid: assignment.createdBy,
    absentScores: Object.fromEntries(emails.map(email => [email, score ?? deleteField()])),
    updatedAt: serverTimestamp()
  }, { merge: true })
}

/** 이 배정에서 고친 기준을 버리고 문항 세트의 기본 기준으로 돌아간다 */
export async function resetRubric(assignmentId, sectionId) {
  await updateDoc(doc(db, 'essayRubrics', assignmentId), {
    [`sections.${sectionId}`]: deleteField(),
    updatedAt: serverTimestamp()
  })
}

/** 문항 세트의 기본 기준 — 문항 id → 기준. 아직 없으면 빈 객체 */
export async function getTemplateRubrics(templateId) {
  const snap = await getDoc(doc(db, 'questionRubrics', templateId))
  return snap.data()?.sections || {}
}

/** 배정에 실제로 쓰이는 기준 — 문항 세트의 기본 기준에 이 배정에서 고친 것을 덮어쓴 것 */
export async function loadRubrics(assignment) {
  const base = assignment.templateId
    // 다른 교사가 만든 문항 세트면 기본 기준을 읽을 수 없다 — 이 배정의 기준만 쓴다
    ? await getTemplateRubrics(assignment.templateId).catch(err => { if (err.code === 'permission-denied') return {}; throw err })
    : {}
  const own = await getDoc(doc(db, 'essayRubrics', assignment.id))
  return { ...base, ...(own.data()?.sections || {}) }
}

/**
 * 같은 문항 세트를 쓴 내 다른 배정에서 채점하며 적은 기준 — 문항마다 가장 최근 배정의 것
 * @returns {Promise<Object<string, {title:string, rubric:object}>>} 문항 id → 기준과 그 배정 이름
 */
export async function findSiblingRubrics(assignment) {
  const siblings = (await listAssignments(assignment.createdBy))
    .filter(a => a.templateId === assignment.templateId && a.id !== assignment.id)
  const snaps = await Promise.all(siblings.map(a => getDoc(doc(db, 'essayRubrics', a.id))))
  const found = {}
  siblings.forEach((a, i) => {
    for (const [id, rubric] of Object.entries(snaps[i].data()?.sections || {})) {
      if (!found[id] && isFilledRubric(rubric)) found[id] = { title: a.title || '(제목 없음)', rubric }
    }
  })
  return found
}

/** 문항 하나의 기준을 문항 세트의 기본 기준으로 저장(다른 문항 기준은 그대로) */
export async function saveTemplateRubric(templateId, sectionId, rubric) {
  await setDoc(doc(db, 'questionRubrics', templateId), {
    teacherUid: auth.currentUser?.uid || '',
    sections: { [sectionId]: rubric },
    updatedAt: serverTimestamp()
  }, { merge: true })
}

/** 문항 세트의 기본 기준 전체를 바꿔 쓴다(지운 문항의 기준은 함께 사라진다) */
export async function saveTemplateRubrics(templateId, sections) {
  await setDoc(doc(db, 'questionRubrics', templateId), {
    teacherUid: auth.currentUser?.uid || '',
    sections,
    updatedAt: serverTimestamp()
  })
}

export async function deleteTemplateRubrics(templateId) {
  await deleteDoc(doc(db, 'questionRubrics', templateId))
}

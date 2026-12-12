// 채점 기준 — sections[문항 id] = { mode, criteria, levels, aiNote } (utils/grading.js normalizeRubric).
//   questionRubrics/{문항 세트 id}  문항을 만들 때 적은 기본 기준·모범답안. 이 세트를 쓰는 모든 배정에 적용된다.
//   essayRubrics/{배정 id}          채점 화면에서 이 배정만 다르게 고친 문항. 있으면 기본 기준 대신 쓴다.
// 문항 세트 문서(reportTemplates)는 학생도 읽을 수 있어서 기준을 거기 두지 않는다(firestore.rules 참고).
import { deleteDoc, deleteField, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { auth, db } from '../firebase.js'

/**
 * @param {string} assignmentId
 * @param {function(Object<string, object>): void} callback 문항 id → 이 배정에서 고친 기준(없으면 빈 객체)
 * @param {function(Error): void} [onError]
 * @returns {function} unsubscribe
 */
export function subscribeRubrics(assignmentId, callback, onError) {
  return onSnapshot(doc(db, 'essayRubrics', assignmentId), snap => {
    callback(snap.data()?.sections || {})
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

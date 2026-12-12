// 채점 기준(essayRubrics) — 문서 ID = 배정 ID, sections[문항 id] = { mode, criteria, levels } (utils/grading.js).
// 문항 세트 문서는 학생도 읽을 수 있어서 기준을 거기 두지 않는다(firestore.rules 참고).
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase.js'

/**
 * @param {string} assignmentId
 * @param {function(Object<string, object>): void} callback 문항 id → 채점 기준(없으면 빈 객체)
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

/** 문항 하나의 채점 기준 저장(다른 문항 기준은 그대로) */
export async function saveRubric(assignment, sectionId, rubric) {
  await setDoc(doc(db, 'essayRubrics', assignment.id), {
    teacherUid: assignment.createdBy,
    sections: { [sectionId]: rubric },
    updatedAt: serverTimestamp()
  }, { merge: true })
}

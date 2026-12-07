import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../firebase.js'

// ─── 모둠 실험 결과(essayTeamResults) ────────────────────────────
//
// 소리 측정기처럼 모둠에 기기가 한 대인 실험은 모둠에서 한 명이 결과를 내면 공동 데이터의
// 같은 반·모둠 학생 보고서에 모두 들어간다. 쓰기는 motion-tracking/public/js/essayBridge.js
// (submitTeamSoundResult)가 하고, 이 앱은 읽기만 한다. 문서 ID {aid}__{setId}__{team}.
// 같은 반 학생이 함께 읽으므로 이메일은 넣지 않는다(제출자 이름만).
// 잠금: 배정 마감 또는 공동 데이터 세트 '수집 마감'(firestore.rules validTeamResultWrite).

const COL = 'essayTeamResults'

export const teamResultId = (assignmentId, setId, team) => `${assignmentId}__${setId}__${team}`

/** 한 모둠의 결과 구독 — 없으면 null */
export function subscribeTeamResult(assignmentId, setId, team, callback) {
  if (!assignmentId || !setId || !team) { callback(null); return () => {} }
  return onSnapshot(doc(db, COL, teamResultId(assignmentId, setId, team)), snap => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null)
  }, err => {
    console.error('모둠 실험 결과 구독 실패:', err)
    callback(null)
  })
}

/** 배정의 모든 모둠 결과 — {`${setId}__${team}`: result} (교사 화면) */
export function subscribeTeamResults(assignmentId, callback) {
  if (!assignmentId) { callback({}); return () => {} }
  const q = query(collection(db, COL), where('assignmentId', '==', assignmentId))
  return onSnapshot(q, snap => {
    const map = {}
    snap.forEach(d => { const r = d.data(); map[`${r.setId}__${r.team}`] = { id: d.id, ...r } })
    callback(map)
  }, err => {
    console.error('모둠 실험 결과 목록 구독 실패:', err)
    callback({})
  })
}

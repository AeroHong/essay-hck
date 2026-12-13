import { addDoc, collection, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { db } from '../firebase.js'
import { listSubmissionsOnce } from './essay.js'
import { getTemplateRubrics } from './rubrics.js'
import { clearPatch, restorePatch, snapshotScores, DELETE } from '../utils/gradingRounds.js'

// ─── 채점 회차 ───
// essayRubrics/{배정 id}/rounds/{id} = { n, label, reason, createdAt, scores(utils/gradingRounds.js snapshotScores),
//   rubrics(이 배정에서 고친 기준), baseRubrics(문항 세트 기본 기준), absentScores }
// essayRubrics/{배정 id}.round = 지금 채점 회차 번호(없으면 1). 교사만 읽는다(firestore.rules).

const roundsOf = aid => collection(db, 'essayRubrics', aid, 'rounds')
const toWrite = patch => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === DELETE ? deleteField() : v]))

/** 보관한 회차 — 오래된 것부터 */
export async function listRounds(assignmentId) {
  const snap = await getDocs(roundsOf(assignmentId))
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.n || 0) - (b.n || 0) || (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0))
}

/** 지금 회차 번호와 배정에서 고친 기준·미참여 점수 */
export async function getCurrentRound(assignmentId) {
  const snap = await getDoc(doc(db, 'essayRubrics', assignmentId))
  const d = snap.data() || {}
  return { n: Number(d.round) || 1, rubrics: d.sections || {}, absentScores: d.absentScores || {} }
}

/** 지금 채점을 보관본으로 만든다 */
async function archiveCurrent(assignment, template, submissions, label, reason) {
  const cur = await getCurrentRound(assignment.id)
  const baseRubrics = assignment.templateId ? await getTemplateRubrics(assignment.templateId).catch(() => ({})) : {}
  await addDoc(roundsOf(assignment.id), {
    n: cur.n,
    label: label || `${cur.n}차`,
    reason: reason || '',
    createdAt: serverTimestamp(),
    scores: snapshotScores(submissions, template),
    rubrics: cur.rubrics,
    baseRubrics,
    absentScores: cur.absentScores
  })
  return cur.n
}

async function writeSubmissions(patches) {
  // 한 번에 500개까지 쓸 수 있다
  const entries = Object.entries(patches)
  for (let i = 0; i < entries.length; i += 400) {
    const batch = writeBatch(db)
    for (const [id, patch] of entries.slice(i, i + 400)) batch.update(doc(db, 'essaySubmissions', id), { ...toWrite(patch), updatedAt: serverTimestamp() })
    await batch.commit()
  }
}

/**
 * 지금 채점을 n차로 보관하고 빈 상태로 n+1차를 시작한다. 채점 기준(이 배정에서 고친 것)과 미참여 점수는 그대로 둔다.
 * @returns {Promise<number>} 새 회차 번호
 */
export async function startNewRound(assignment, template, { hideScores }) {
  const submissions = await listSubmissionsOnce(assignment.id, assignment.createdBy)
  const n = await archiveCurrent(assignment, template, submissions)
  const patch = clearPatch(template, hideScores)
  await writeSubmissions(Object.fromEntries(submissions.map(s => [s.id, patch])))
  await setDoc(doc(db, 'essayRubrics', assignment.id), { teacherUid: assignment.createdBy, round: n + 1, updatedAt: serverTimestamp() }, { merge: true })
  return n + 1
}

/**
 * 보관한 회차로 되돌린다 — 지금 채점은 먼저 '(되돌리기 전)'으로 보관한다. 그 회차의 이 배정 기준도 되돌린다.
 * 보관본에 없는 학생(그 뒤에 들어온 학생)의 점수는 그대로 둔다.
 */
export async function restoreRound(assignment, template, round) {
  const submissions = await listSubmissionsOnce(assignment.id, assignment.createdBy)
  const cur = await archiveCurrent(assignment, template, submissions, null, `${round.label}(으)로 되돌리기 전`)
  const patches = {}
  for (const s of submissions) if (round.scores?.[s.id]) patches[s.id] = restorePatch(round.scores[s.id], template)
  await writeSubmissions(patches)
  await setDoc(doc(db, 'essayRubrics', assignment.id), { teacherUid: assignment.createdBy, round: cur + 1, sections: round.rubrics || {}, updatedAt: serverTimestamp() }, { merge: true })
}

/** 지금 채점을 보관본 모양으로(비교 화면에서 '지금'으로 쓴다) */
export async function currentSnapshot(assignment, template) {
  return snapshotScores(await listSubmissionsOnce(assignment.id, assignment.createdBy), template)
}

import {
  addDoc, collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch
} from 'firebase/firestore'
import { auth, db } from '../firebase.js'

// ─── 공동 데이터 수집(essayDataSets) ─────────────────────────────
//
// 배정 하나에 반마다 데이터 세트 하나: essayDataSets/{setId} = {assignmentId, teacherUid, label('1반'),
//   members: {학번 또는 'name:이름': {no, name, team}}, status: 'collecting' | 'locked'}
// 측정 행: essayDataSets/{setId}/rows/{t모둠-순번} = {team, seq, trial, cond, values, flag,
//   updatedBy, updatedByName, updatedAt, excluded?, excludeReason?}
// 설계(어떤 행이 있는지)는 배정 문서의 dataCollection.design에 있다(utils/dataCollection.js planRows).
// 성적은 여기에 저장하지 않는다 — 편성 계산은 교사 브라우저에서만 하고 결과(모둠 번호)만 남긴다.
// 잠금 규칙(수집 중·배정 열림·교사 전용 필드)은 firestore.rules가 강제한다.

const SETS = 'essayDataSets'

/**
 * 같은 Classroom 수업으로 만든 내 다른 배정의 반(모둠 편성) — 새 배정에서 편성을 다시 쓰려고.
 * 모둠이 정해진 학생이 있는 반만, 최근 수정 순. 배정 제목을 붙인다.
 * @returns {Promise<Array<{id, label, courseId, members, assignmentId, assignmentTitle, updatedAt}>>}
 */
export async function listCourseGroupings(teacherUid, courseIds, excludeAssignmentId) {
  const ids = [...new Set((courseIds || []).filter(Boolean))]
  if (!teacherUid || !ids.length) return []
  // 교사 한 명의 반은 많지 않아 수업 거르기는 브라우저에서(복합 색인 없이)
  const snap = await getDocs(query(collection(db, SETS), where('teacherUid', '==', teacherUid)))
  const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .filter(s => ids.includes(s.courseId) && s.assignmentId !== excludeAssignmentId &&
      Object.values(s.members || {}).some(m => m.team && !m.missing))
  const titles = {}
  await Promise.all([...new Set(list.map(s => s.assignmentId))].map(async aid => {
    const a = await getDoc(doc(db, 'essayAssignments', aid)).catch(() => null)
    titles[aid] = a?.exists() ? (a.data().title || '제목 없는 배정') : '지운 배정'
  }))
  return list
    .map(s => ({ ...s, assignmentTitle: titles[s.assignmentId] }))
    .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0))
}

/** 배정의 데이터 세트(반) 목록 실시간 구독 — 반 이름 순 */
export function subscribeDataSets(assignmentId, callback) {
  const q = query(collection(db, SETS), where('assignmentId', '==', assignmentId))
  return onSnapshot(q, snap => {
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    list.sort((a, b) => (a.label || '').localeCompare(b.label || '', 'ko', { numeric: true }))
    callback(list)
  }, err => {
    console.error('데이터 세트 구독 실패:', err)
    callback(null, err)
  })
}

/**
 * @param {object} assignment
 * @param {string} label 반 이름
 * @param {{courseId?: string, courseName?: string, members?: object}} [extra] Classroom 수업과 연결할 때
 */
export async function createDataSet(assignment, label, extra = {}) {
  const ref = await addDoc(collection(db, SETS), {
    assignmentId: assignment.id,
    teacherUid: assignment.createdBy,
    label: String(label || '').trim() || '우리 반',
    members: extra.members || {},
    ...(extra.courseId && { courseId: extra.courseId, courseName: extra.courseName || '' }),
    status: 'collecting',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return ref.id
}

export async function updateDataSet(setId, patch) {
  await updateDoc(doc(db, SETS, setId), { ...patch, updatedAt: serverTimestamp() })
}

/**
 * 학생 한 명의 모둠만 바꾼다 — 명단 전체를 덮어쓰지 않아서, 빠르게 여러 명을 옮겨도 앞의 변경이 묻히지 않는다.
 * 키에 ':' 같은 글자가 있어(예: 'h:…', 'name:홍길동') FieldPath로 가리킨다.
 * @param {number|null} team null이면 '모둠 없음'
 */
export async function setMemberTeam(setId, key, team) {
  await updateDoc(doc(db, SETS, setId), new FieldPath('members', key, 'team'), team || null, 'updatedAt', serverTimestamp())
}

/** 학생 한 명을 명단에서 지운다(그 학생 칸만). */
export async function removeMember(setId, key) {
  await updateDoc(doc(db, SETS, setId), new FieldPath('members', key), deleteField(), 'updatedAt', serverTimestamp())
}

/** 학생 한 명을 명단에 넣는다(그 학생 칸만). */
export async function putMember(setId, key, member) {
  await updateDoc(doc(db, SETS, setId), new FieldPath('members', key), member, 'updatedAt', serverTimestamp())
}

/** 반 삭제 — 측정 행까지 지운다(교사 전용). */
export async function deleteDataSet(setId) {
  const rows = await getDocs(collection(db, SETS, setId, 'rows'))
  for (let i = 0; i < rows.docs.length; i += 400) {
    const batch = writeBatch(db)
    rows.docs.slice(i, i + 400).forEach(d => batch.delete(d.ref))
    await batch.commit()
  }
  await deleteDoc(doc(db, SETS, setId))
}

/** 측정 행 실시간 구독 — {rowId: data}. 오류면 callback(null, err) */
export function subscribeRows(setId, callback) {
  return onSnapshot(collection(db, SETS, setId, 'rows'), snap => {
    callback(Object.fromEntries(snap.docs.map(d => [d.id, d.data()])))
  }, err => {
    console.error('측정 행 구독 실패:', err)
    callback(null, err)
  })
}

/**
 * 측정 행 저장(학생·교사 공용). 지운 측정값은 null로 보낸다 — merge 저장이라 키를 빼면 예전 값이 남는다.
 * 교사 전용 필드(excluded·excludeReason)는 건드리지 않는다.
 * @param {string} setId
 * @param {{id, team, seq, trial, cond}} plan planRows의 한 행
 * @param {{values: Record<string, number|null>, flag: boolean}} data
 * @param {string} byName 입력한 사람 이름(교사 화면 표시용)
 */
export async function saveRow(setId, plan, { values, flag }, byName) {
  await setDoc(doc(db, SETS, setId, 'rows', plan.id), {
    team: plan.team,
    seq: plan.seq,
    trial: plan.trial,
    cond: plan.cond,
    values,
    flag: Boolean(flag),
    updatedBy: auth.currentUser?.uid || '',
    updatedByName: byName || '',
    updatedAt: serverTimestamp()
  }, { merge: true })
}

/** 교사: 분석 제외 지정/해제 — 사유를 남긴다. 행이 아직 없으면(미입력) 만들지 않는다. */
export async function setRowExcluded(setId, rowId, excluded, reason = '') {
  await updateDoc(doc(db, SETS, setId, 'rows', rowId), {
    excluded: Boolean(excluded),
    excludeReason: excluded ? String(reason || '').trim() : ''
  })
}

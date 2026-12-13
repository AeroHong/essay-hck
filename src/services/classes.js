import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { db } from '../firebase.js'
import { rosterFromClasses } from '../utils/classRoster.js'
import { writeRosterCache } from '../utils/rosterCache.js'
import { isGradingEnabled } from '../utils/grading.js'
import { listSubmissionsOnce } from './essay.js'
import { getTemplate } from './reportTemplates.js'

// ─── 반(essayClasses) ─────────────────────────────
// essayClasses/{id} = { teacherUid, name, year(학년도), term('1학기'|'2학기'), courseId, courseName(Classroom 수업),
//   members: {이메일(소문자): {name}}, rosterLoadedAt, archived, createdAt, updatedAt }
// 학생 이메일이 있어 교사 본인만 읽는다(firestore.rules). 배정과는 Classroom 수업(courseId)으로 이어진다 —
// 배정의 classrooms[].courseId가 반의 courseId와 같으면 그 반의 배정이다(utils/classRoster.js).

const CLASSES = 'essayClasses'

/** 교사의 반 전부(보관한 반 포함) — 학년도 최신, 이름 순 */
export async function listClasses(teacherUid) {
  const snap = await getDocs(query(collection(db, CLASSES), where('teacherUid', '==', teacherUid)))
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.year || 0) - (a.year || 0) || (a.name || '').localeCompare(b.name || '', 'ko', { numeric: true }))
}

export async function getClass(classId) {
  const snap = await getDoc(doc(db, CLASSES, classId))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

/**
 * @param {string} teacherUid
 * @param {{name, year, term, courseId?, courseName?, members?}} data
 */
export async function createClass(teacherUid, data) {
  const ref = await addDoc(collection(db, CLASSES), {
    teacherUid,
    name: String(data.name || '').trim() || '이름 없는 반',
    year: data.year,
    term: data.term,
    courseId: data.courseId || '',
    courseName: data.courseName || '',
    members: data.members || {},
    rosterLoadedAt: data.members ? Date.now() : null,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return ref.id
}

export async function updateClass(classId, patch) {
  await updateDoc(doc(db, CLASSES, classId), { ...patch, updatedAt: serverTimestamp() })
}

/** 명단 새로 고침 — 통째로 바꾼다(전학·반 이동 반영) */
export async function saveClassMembers(classId, members) {
  await updateDoc(doc(db, CLASSES, classId), { members, rosterLoadedAt: Date.now(), updatedAt: serverTimestamp() })
}

/** 반만 지운다(배정·답안·점수는 그대로) */
export async function deleteClass(classId) {
  await deleteDoc(doc(db, CLASSES, classId))
}

/**
 * 배정의 Classroom 수업마다 반이 있으면 반 명단을 합쳐 돌려준다(없으면 null) — 다른 PC에서도 명단이 보이게.
 * 찾으면 이 기기 명단 저장(utils/rosterCache.js)도 맞춰 둔다.
 */
export async function loadAssignmentClassRoster(teacherUid, assignment, courseIds) {
  const found = rosterFromClasses(await listClasses(teacherUid), courseIds)
  if (found) writeRosterCache(assignment.id, found)
  return found
}

/**
 * 배정 대시보드에서 Classroom 명단을 새로 불러왔을 때 같은 수업의 반 명단도 새로 고친다. 반이 없는 수업은
 * 그 학년도 반을 새로 만든다.
 * @param {string} teacherUid
 * @param {Array<{courseId, courseName, members}>} perCourse
 * @returns {Promise<{updated: number, created: number}>}
 */
export async function syncClassesFromRoster(teacherUid, perCourse, { year, term }) {
  const classes = await listClasses(teacherUid)
  let updated = 0
  let created = 0
  for (const c of perCourse) {
    if (!Object.keys(c.members).length) continue
    const matches = classes.filter(x => x.courseId === c.courseId && !x.archived)
    if (matches.length) {
      for (const m of matches) await saveClassMembers(m.id, c.members)
      updated += matches.length
    } else {
      await createClass(teacherUid, { name: c.courseName || '이름 없는 반', year, term, courseId: c.courseId, courseName: c.courseName, members: c.members })
      created++
    }
  }
  return { updated, created }
}

/**
 * 반별 성적표에 쓸 배정 데이터 — 채점을 켠 배정마다 양식·제출물(제외 학생 뺌)·미참여 점수를 모은다.
 * @param {string} teacherUid
 * @param {Array<object>} assignments 이 반이 들어간 배정
 * @returns {Promise<Array<{assignment, template, submissions, absentScores}>>}
 */
export async function loadGradebookColumns(teacherUid, assignments) {
  return Promise.all(assignments.filter(isGradingEnabled).map(async assignment => {
    const [template, submissions, rubricSnap] = await Promise.all([
      assignment.templateId ? getTemplate(assignment.templateId) : null,
      listSubmissionsOnce(assignment.id, teacherUid),
      getDoc(doc(db, 'essayRubrics', assignment.id))
    ])
    return { assignment, template, submissions, absentScores: rubricSnap.data()?.absentScores || {} }
  }))
}

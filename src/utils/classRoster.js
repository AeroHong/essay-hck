// 반(essayClasses) 명단 → 배정 대시보드·채점 화면이 쓰는 명단 모양 {이메일: {courseId, name}}(utils/rosterCache.js와 같음).

/** Classroom 학생 목록(listCourseStudents) → 반 문서의 members {이메일: {name}} */
export function membersFromStudents(students) {
  const members = {}
  for (const s of students || []) {
    const email = (s.email || '').toLowerCase()
    if (email) members[email] = { name: s.name || '' }
  }
  return members
}

/**
 * 배정에 걸린 Classroom 수업마다 같은 수업을 연결한 반을 찾아 명단을 합친다. 수업 하나라도 반이 없거나
 * 명단이 비었으면 null(이때는 예전처럼 Classroom에서 불러온다).
 * @param {Array<{courseId, members, rosterLoadedAt}>} classes 교사의 반
 * @param {string[]} courseIds 배정의 Classroom 수업
 * @returns {{roster: Object<string, {courseId: string, name: string}>, loadedAt: number}|null}
 */
export function rosterFromClasses(classes, courseIds) {
  const ids = [...new Set((courseIds || []).filter(Boolean))]
  if (!ids.length) return null
  const roster = {}
  let loadedAt = Infinity
  for (const courseId of ids) {
    const cls = (classes || []).find(c => c.courseId === courseId && !c.archived && Object.keys(c.members || {}).length)
    if (!cls) return null
    for (const [email, m] of Object.entries(cls.members)) roster[email] = { courseId, name: m.name || '' }
    loadedAt = Math.min(loadedAt, toMillis(cls.rosterLoadedAt) || 0)
  }
  return { roster, loadedAt: Number.isFinite(loadedAt) ? loadedAt : 0 }
}

const toMillis = t => (typeof t === 'number' ? t : t?.toMillis?.() || 0)

/** 반이 들어간 배정 — 배정의 Classroom 수업 중 하나가 반의 수업이면 */
export function assignmentsOfClass(cls, assignments, classroomsOf) {
  if (!cls?.courseId) return []
  return (assignments || []).filter(a => classroomsOf(a).some(c => c.courseId === cls.courseId))
}

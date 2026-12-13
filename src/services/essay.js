import {
  collection,
  doc,
  addDoc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  serverTimestamp,
  increment,
  arrayUnion,
  deleteField
} from 'firebase/firestore'
import { auth, db } from '../firebase.js'

// ─── 지문(essayPassages) CRUD ──────────────────────────────────
//
// 교사별로 독립적으로 관리한다 — createdBy로 만든 사람을 표시하고, list 계열 함수는
// teacherUid를 주면 본인 것만, 안 주면 전체(super_admin 전용, firestore.rules가 강제)를
// 돌려준다.

/**
 * 지문 생성 (createdBy는 현재 로그인 계정)
 * @param {object} data {title, bodyText, imageUrls, videoUrl, questionPrompt, wordLimitGuide}
 * @returns {Promise<string>} passageId
 */
export async function createPassage(data) {
  const docRef = await addDoc(collection(db, 'essayPassages'), {
    title: data.title || '',
    bodyText: data.bodyText || '',
    bodyHtml: data.bodyHtml || '',
    imageUrls: data.imageUrls || [],
    videoUrl: data.videoUrl || '',
    questionPrompt: data.questionPrompt || '',
    wordLimitGuide: data.wordLimitGuide || 800,
    active: true,
    createdBy: auth.currentUser?.uid || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return docRef.id
}

/**
 * 지문 수정
 * @param {string} passageId
 * @param {object} data
 */
export async function updatePassage(passageId, data) {
  await updateDoc(doc(db, 'essayPassages', passageId), {
    ...data,
    updatedAt: serverTimestamp()
  })
}

/**
 * 지문 단건 조회
 * @param {string} passageId
 * @returns {Promise<object|null>}
 */
export async function getPassage(passageId) {
  const snap = await getDoc(doc(db, 'essayPassages', passageId))
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() }
}

/**
 * 지문 목록 조회 (최신순, 클라이언트 정렬)
 * @param {string} [teacherUid] 주면 그 교사가 만든 것만(교사용), 안 주면 전체(super_admin용)
 * @returns {Promise<Array>}
 */
export async function listPassages(teacherUid) {
  const q = teacherUid
    ? query(collection(db, 'essayPassages'), where('createdBy', '==', teacherUid))
    : collection(db, 'essayPassages')
  const snap = await getDocs(q)
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const ta = a.createdAt?.toDate?.() || new Date(0)
      const tb = b.createdAt?.toDate?.() || new Date(0)
      return tb - ta
    })
}

/**
 * 지문 삭제. 이 지문을 쓰는 배정이 남아있으면 그 배정이 깨지므로(학생 화면에서 지문을 못
 * 찾아 에러가 남), 호출 전에 listAssignmentsUsingPassage로 참조 여부를 먼저 확인해야 한다.
 * @param {string} passageId
 */
export async function deletePassage(passageId) {
  await deleteDoc(doc(db, 'essayPassages', passageId))
}

/**
 * 이 지문을 passageId로 참조하는 배정 목록 — 삭제 전 경고/차단용.
 * @param {string} passageId
 * @returns {Promise<Array<{id: string, title: string}>>}
 */
export async function listAssignmentsUsingPassage(passageId) {
  const snap = await getDocs(query(collection(db, 'essayAssignments'), where('passageId', '==', passageId)))
  return snap.docs.map(d => ({ id: d.id, title: d.data().title || '(제목 없음)' }))
}

// ─── 배정(essayAssignments) CRUD ───────────────────────────────

/**
 * 배정 생성 (createdBy는 현재 로그인 계정 — 이 배정으로 생기는 제출물도 같은 teacherUid를 갖는다)
 * @param {object} data {passageId, title, dueAt, wordLimit, responseType, templateId, calculatorEnabled}
 *   responseType: 'essay'(기본, passageId 필수, 자유서술 한 칸) |
 *     'essay_calculator'("서술형 평가-문항", templateId 필수 + passageId 선택 — structured와
 *     동일하게 양식 문항별로 답변하고 채점 기능이 딸려 있음. 과목 무관하게 쓰는 문항형
 *     서술평가에 사용) |
 *     'structured'(templateId 필수, passageId 선택, 양식 항목별 작성, 채점 없음)
 *   calculatorEnabled: responseType이 'essay_calculator'일 때만 의미 있는 별도 체크박스 —
 *     계산이 필요한 과목만 켠다(과목 무관 플랫폼이라 "서술형 평가-문항"을 고른다고 계산기가
 *     자동으로 붙지는 않음). 그 외 responseType에서는 항상 false로 저장.
 *   waitingRoomEnabled: 켜면 학생은 교사가 "평가 시작"(startExam)을 누르기 전까지 문항 없이
 *     연습용 입력창·계산기만 보는 대기실에 머문다. examStartedAt이 채워지는 순간 문항이 열린다.
 *   timeLimitMinutes: 제한시간(분, 없으면 null). 대기실을 쓰면 examStartedAt부터, 안 쓰면
 *     학생별 제출물 startedAt부터 잰다(utils/examTimer.js의 getExamDeadlineMs). 시간이 다 되면
 *     학생 화면이 그때까지 쓴 내용으로 자동 제출한다.
 * @returns {Promise<string>} assignmentId
 */
/** 이메일의 @ 뒤 도메인만 뽑는다(없으면 빈 문자열) — 학생 계정이 배정을 만든 교사와 같은
 *  학교 도메인인지 비교하는 데 쓴다(services/users.js의 학번·이름 수동 입력 분기). */
function emailDomain(email) {
  const i = (email || '').indexOf('@')
  return i >= 0 ? email.slice(i + 1) : ''
}

export async function createAssignment(data) {
  const docRef = await addDoc(collection(db, 'essayAssignments'), {
    passageId: data.passageId || null,
    responseType: data.responseType || 'essay',
    templateId: data.templateId || null,
    calculatorEnabled: !!data.calculatorEnabled,
    waitingRoomEnabled: !!data.waitingRoomEnabled,
    examStartedAt: null,
    timeLimitMinutes: data.timeLimitMinutes || null,
    // 화면 이탈 감지 — 제한시간이 있는 배정에서만 의미가 있다(utils/focusGuard.js의 isFocusGuardActive).
    focusGuardEnabled: data.focusGuardEnabled !== false,
    // 실험 연결 — {tool:'motion-tracker', mode:'free', required} 또는 null.
    // 학생 작성 화면에 실험 카드를 띄우고 대시보드에 실험 열을 추가한다(services/experiments.js).
    experiment: data.experiment || null,
    // 공동 데이터 수집 — {design} 또는 null(utils/dataCollection.js). 반별 측정 데이터는 essayDataSets.
    dataCollection: data.dataCollection || null,
    // 채점 사용 — 양식을 쓰는 배정(structured·essay_calculator)에서 켤 수 있다(utils/grading.js)
    gradingEnabled: !!data.gradingEnabled,
    title: data.title || '',
    dueAt: data.dueAt || null,
    wordLimit: data.wordLimit || null,
    status: 'open',
    classroom: null,
    createdBy: auth.currentUser?.uid || '',
    // 학생은 다른 사용자(교사)의 users/{uid} 문서를 읽을 권한이 없어서, 배정을 만들 때
    // 교사 이메일의 도메인만 이 문서에 함께 저장해둔다 — 학생 쪽에서 "같은 학교 도메인인지"를
    // 판단하는 유일한 방법이라 여기서 반드시 채워야 한다.
    teacherDomain: emailDomain(auth.currentUser?.email),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return docRef.id
}

/**
 * 배정 수정 (Classroom 게시 정보, 마감 상태 등)
 * @param {string} assignmentId
 * @param {object} data
 */
export async function updateAssignment(assignmentId, data) {
  await updateDoc(doc(db, 'essayAssignments', assignmentId), {
    ...data,
    // 예전에 만든 배정엔 teacherDomain이 없을 수 있다 — 수정할 때마다 채워 넣어 자연스럽게
    // 새 배정과 동일한 방식으로 동작하게 한다.
    teacherDomain: emailDomain(auth.currentUser?.email),
    updatedAt: serverTimestamp()
  })
}

/**
 * assignment.classrooms(배열, 신규)와 assignment.classroom(단일 객체, 구버전) 중 있는 쪽을
 * 항상 배열로 정규화해서 돌려준다 — 한 배정을 여러 Classroom 수업에 동시 게시할 수 있게
 * 되면서 필드를 배열로 바꿨는데, 기존에 만들어진 배정은 여전히 단일 classroom 필드만
 * 갖고 있어서(마이그레이션 스크립트 없이) 읽는 쪽에서 이 함수로 통일한다.
 * @param {object} assignment
 * @returns {Array<object>} 게시된 적 없으면 빈 배열
 */
export function getAssignmentClassrooms(assignment) {
  if (Array.isArray(assignment?.classrooms)) return assignment.classrooms
  if (assignment?.classroom) return [assignment.classroom]
  return []
}

/**
 * 배정 단건 조회
 * @param {string} assignmentId
 * @returns {Promise<object|null>}
 */
export async function getAssignment(assignmentId) {
  const snap = await getDoc(doc(db, 'essayAssignments', assignmentId))
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() }
}

/**
 * 배정 단건 실시간 구독 — 학생 작성 화면이 대기실(waitingRoomEnabled) 상태에서 교사의
 * "평가 시작"(examStartedAt)을 새로고침 없이 바로 알아채는 데 쓴다.
 * @param {string} assignmentId
 * @param {function(object|null): void} callback 문서가 없으면 null
 * @param {function(Error): void} [onError]
 * @returns {function} unsubscribe
 */
export function subscribeAssignment(assignmentId, callback, onError) {
  return onSnapshot(doc(db, 'essayAssignments', assignmentId), (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null)
  }, (err) => {
    console.error('배정 구독 실패:', err)
    onError?.(err)
  })
}

/**
 * 대기실을 쓰는 배정의 평가를 시작한다 — 접속 중인 학생 화면이 subscribeAssignment로 이
 * 값을 받아 곧바로 문항을 불러온다. 시각은 서버 기준으로 찍는다.
 * @param {string} assignmentId
 */
export async function startExam(assignmentId) {
  await updateAssignment(assignmentId, { examStartedAt: serverTimestamp(), examPausedAt: null, pausedTotalMs: 0 })
}

/**
 * 진행 중인 평가를 일시정지한다("대기실로 보내기") — 작성 중인 학생 화면은 문항이 가려지고
 * 대기실 화면으로 바뀌며, 남은 시간이 멈춘다(utils/examTimer.js의 getPausedAtMs).
 * @param {string} assignmentId
 */
export async function pauseExam(assignmentId) {
  await updateAssignment(assignmentId, { examPausedAt: serverTimestamp() })
}

/**
 * 일시정지를 풀고 멈춰 있던 시간만큼 제한시간을 뒤로 민다.
 * @param {string} assignmentId
 * @param {number} pausedMs 멈춰 있던 시간(ms, 서버 시계 기준으로 계산해서 넘긴다)
 */
export async function resumeExam(assignmentId, pausedMs) {
  await updateAssignment(assignmentId, { examPausedAt: null, pausedTotalMs: increment(Math.max(0, Math.round(pausedMs))) })
}

/**
 * 추가 응시(결석생 재평가) 열기 — 마감을 풀되 makeupEmails에 든 학생만 새로 응시할 수 있다
 * (EssayWritePage의 makeupBlocked). 대기실 배정은 평가 시작/일시정지 상태를 초기화해서 교사가
 * "평가 시작"을 다시 누르면 추가 응시 학생들의 제한시간이 그때부터 흐른다. 원래 회차의 시작
 * 시각은 previousSessions에 남겨둔다.
 * @param {object} assignment 현재 배정(id 포함)
 * @param {string[]} emails 추가 응시를 허용할 학생 이메일
 */
export async function openMakeupExam(assignment, emails) {
  const data = {
    status: 'open',
    makeupEmails: emails.map(e => e.toLowerCase()),
    makeupOpenedAt: serverTimestamp()
  }
  if (assignment.waitingRoomEnabled) {
    Object.assign(data, { examStartedAt: null, examPausedAt: null, pausedTotalMs: 0 })
    if (assignment.examStartedAt) {
      data.previousSessions = arrayUnion({
        startedAt: assignment.examStartedAt,
        pausedTotalMs: Number(assignment.pausedTotalMs) || 0,
        makeup: Array.isArray(assignment.makeupEmails) && assignment.makeupEmails.length > 0
      })
    }
  }
  await updateAssignment(assignment.id, data)
}

/** 추가 응시 대상 제한을 없앤다 — 이후엔 일반 배정처럼 누구나 들어올 수 있다. */
export async function clearMakeupExam(assignmentId) {
  await updateAssignment(assignmentId, { makeupEmails: deleteField() })
}


/**
 * 제출물을 Classroom 명단의 학생(이메일)과 교사가 직접 연결한다 — 학생이 명단과 다른 계정으로
 * 로그인해 이메일로 자동 매칭이 안 될 때 쓴다. 대시보드는 studentEmail보다 이 값을 먼저 본다.
 * @param {string} subId
 * @param {string|null} email null이면 연결 해제
 */
export async function linkSubmissionToRoster(subId, email) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    rosterEmail: email ? email.toLowerCase() : deleteField()
  })
}

/**
 * 배정 목록 조회 (최신순)
 * @param {string} [teacherUid] 주면 그 교사가 만든 것만(교사용), 안 주면 전체(super_admin용)
 * @returns {Promise<Array>}
 */
export async function listAssignments(teacherUid) {
  const q = teacherUid
    ? query(collection(db, 'essayAssignments'), where('createdBy', '==', teacherUid))
    : collection(db, 'essayAssignments')
  const snap = await getDocs(q)
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const ta = a.createdAt?.toDate?.() || new Date(0)
      const tb = b.createdAt?.toDate?.() || new Date(0)
      return tb - ta
    })
}

/**
 * 배정 삭제. 이미 들어온 학생 제출물(essaySubmissions)은 같이 지우지 않는다 — 작성 기록은
 * 보존하되, 배정 문서가 없어지면 목록/대시보드에서는 더 이상 접근할 수 없게 된다. 삭제 전
 * countSubmissionsForAssignment로 몇 건이 걸려있는지 미리 보여주는 걸 권장한다.
 * @param {string} assignmentId
 */
export async function deleteAssignment(assignmentId) {
  await deleteDoc(doc(db, 'essayAssignments', assignmentId))
}

/**
 * 배정에 달린 제출물 개수 — 삭제 확인 문구에 쓴다.
 * @param {string} assignmentId
 * @param {string} [teacherUid] teacher 역할로 부를 땐 반드시 넘겨야 한다(firestore.rules의
 *   list 규칙이 쿼리에 teacherUid where절을 요구함) — subscribeSubmissions와 같은 이유.
 * @returns {Promise<number>}
 */
export async function countSubmissionsForAssignment(assignmentId, teacherUid) {
  const clauses = [where('assignmentId', '==', assignmentId)]
  if (teacherUid) clauses.push(where('teacherUid', '==', teacherUid))
  const snap = await getDocs(query(collection(db, 'essaySubmissions'), ...clauses))
  return snap.docs.filter(d => !isOwnPreview(d.data())).length
}

// ─── 제출물(essaySubmissions) ───────────────────────────────────

function submissionId(assignmentId, uid) {
  return `${assignmentId}__${uid}`
}

const emptySectionAnswer = () => ({
  text: '',
  charCount: 0,
  pasteCount: 0,
  pastedCharTotal: 0,
  keydownCount: 0,
  inputEventCount: 0,
  aiFlags: { phraseMatches: [], markdownHits: false, score: 0 },
  score: null // 채점 점수('essay_calculator'만 사용) — saveGrading()이 채운다
})

/**
 * 제출물 문서를 없으면 생성하고(upsert), 항상 최신 데이터를 반환
 * @param {string} assignmentId
 * @param {{uid: string, name: string, class: string, email?: string}} student email은 Classroom
 *   로스터와 매칭해 "어느 반 학생인지" 그룹으로 보여주는 데 쓴다(AssignmentDashboard.jsx) —
 *   없어도 다른 기능엔 지장 없고, 그 학생만 "매칭 안 됨"으로 분류된다.
 * @param {string} teacherUid 이 배정을 만든 교사 uid(essayAssignments.createdBy) — 제출물에도
 *   그대로 찍어둬야 그 교사의 대시보드 list 쿼리가 firestore.rules를 통과한다.
 * @param {Array<{id:string}>} [templateSections] 구조화된 응답(reportTemplates.sections)이면
 *   넘긴다 — 각 섹션 키를 빈 값으로 미리 채워둬서 화면 코드가 "이 키가 있는지"를 매번
 *   체크하지 않아도 되게 한다. 안 넘기면 지금까지의 essay 타입(text 한 칸)으로 만든다.
 * @returns {Promise<object>}
 */
export async function getOrCreateSubmission(assignmentId, student, teacherUid, templateSections, { create = true } = {}) {
  const id = submissionId(assignmentId, student.uid)
  const ref = doc(db, 'essaySubmissions', id)
  const snap = await getDoc(ref)
  if (snap.exists()) return { id, ...snap.data() }
  // 마감한 배정은 새로 만들지 않는다(빈 답안이 '참여'로 잡히지 않게) — 규칙도 막는다
  if (!create) return null

  const base = {
    assignmentId,
    teacherUid: teacherUid || '',
    studentUid: student.uid,
    studentName: student.name || '',
    studentClass: student.class || '',
    studentEmail: student.email || '',
    charCount: 0,
    status: 'draft',
    startedAt: serverTimestamp(),
    lastSavedAt: serverTimestamp(),
    submittedAt: null,
    pasteCount: 0,
    pastedCharTotal: 0,
    keydownCount: 0,
    inputEventCount: 0,
    aiFlags: { phraseMatches: [], markdownHits: false, score: 0 },
    updatedAt: serverTimestamp()
  }

  const initial = templateSections?.length
    ? {
      ...base,
      sections: Object.fromEntries(templateSections.map(sec => [sec.id, emptySectionAnswer()]))
    }
    : { ...base, text: '' }

  await setDoc(ref, initial)
  return { id, ...initial }
}

/**
 * 작성 중 초안 자동저장 (status 변경 없음)
 * @param {string} subId
 * @param {{text: string, charCount: number, aiFlags: object}} data
 */
export async function saveSubmissionDraft(subId, data) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    text: data.text,
    charCount: data.charCount,
    aiFlags: data.aiFlags,
    lastSavedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
}

/**
 * 최종 제출 (잠금)
 * @param {string} subId
 * @param {{text: string, charCount: number, aiFlags: object}} data
 * @param {{auto?: boolean}} [options] auto: 제한시간 종료로 자동 제출됨(대시보드 표시용)
 */
export async function submitSubmission(subId, data, { auto = false } = {}) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    text: data.text,
    charCount: data.charCount,
    aiFlags: data.aiFlags,
    status: 'submitted',
    autoSubmitted: auto,
    submittedAt: serverTimestamp(),
    lastSavedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
}

/**
 * 구조화된 응답(섹션별) 초안 자동저장 — essay 타입의 saveSubmissionDraft에 대응.
 * charCount는 섹션 합계로 다시 계산해 최상위에도 저장해둔다(대시보드가 매번 섹션을 다
 * 훑지 않아도 되게).
 * @param {string} subId
 * @param {Record<string, {text:string, charCount:number, aiFlags:object}>} sections
 */
export async function saveSectionsDraft(subId, sections) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    sections,
    charCount: sumSectionCharCounts(sections),
    lastSavedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
}

/**
 * 구조화된 응답 최종 제출 (잠금) — essay 타입의 submitSubmission에 대응.
 * 필수 섹션이 비어있는지 같은 검증은 호출부(StructuredReportEditor)에서 미리 한다.
 * @param {string} subId
 * @param {Record<string, {text:string, charCount:number, aiFlags:object}>} sections
 * @param {{auto?: boolean}} [options] auto: 제한시간 종료로 자동 제출됨(대시보드 표시용)
 */
export async function submitSections(subId, sections, { auto = false } = {}) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    sections,
    charCount: sumSectionCharCounts(sections),
    status: 'submitted',
    autoSubmitted: auto,
    submittedAt: serverTimestamp(),
    lastSavedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
}

function sumSectionCharCounts(sections) {
  return Object.values(sections || {}).reduce((sum, s) => sum + (s.charCount || 0), 0)
}

/**
 * 제출 잠금 해제 (교사 전용 — 재수정 허용). 제한시간이 있는 배정이면 이미 시간이 지났을
 * 테니, 다시 열어준 학생은 제한시간에서 빼준다(timeLimitWaived) — 안 그러면 여는 순간 학생
 * 화면이 곧바로 다시 자동 제출해버린다.
 * @param {string} subId
 */
export async function reopenSubmission(subId) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    status: 'draft',
    timeLimitWaived: true,
    forceSubmitted: false,
    autoSubmitted: false,
    updatedAt: serverTimestamp()
  })
}

/**
 * 이 학생만 제한시간을 처음부터 다시 준다(결석생 재응시 등 — 교사 전용). 지금 시각부터
 * 제한시간이 새로 흐르고(utils/examTimer.js의 timerRestartedAt), 제출돼 있으면 다시 연다.
 * 쓰던 답안·작성 기록은 그대로 두고, 재열기와 달리 제한시간은 계속 적용된다.
 * 배정이 마감됐거나 추가 응시 대상 제한(makeupEmails)이 걸려 있으면 이 학생이 들어올 수 있게
 * 대상 목록에 넣는다 — 마감된 배정은 이 학생만 들어오도록 열린다(EssayWritePage의 makeupBlocked).
 * @param {object} sub 제출물(id, studentEmail)
 * @param {object} assignment 현재 배정(id 포함)
 */
export async function restartSubmissionTimer(sub, assignment) {
  const email = (sub.studentEmail || '').toLowerCase()
  const makeupActive = Array.isArray(assignment.makeupEmails) && assignment.makeupEmails.length > 0
  if (assignment.status === 'closed') {
    await updateAssignment(assignment.id, {
      status: 'open',
      makeupEmails: makeupActive ? arrayUnion(email) : [email]
    })
  } else if (makeupActive && !assignment.makeupEmails.includes(email)) {
    await updateAssignment(assignment.id, { makeupEmails: arrayUnion(email) })
  }
  await updateDoc(doc(db, 'essaySubmissions', sub.id), {
    status: 'draft',
    timerRestartedAt: serverTimestamp(),
    timeLimitWaived: false,
    forceSubmitted: false,
    autoSubmitted: false,
    submittedAt: null,
    updatedAt: serverTimestamp()
  })
}

// ─── 채점 ('essay_calculator'만 사용) ───────────────────────────
//
// 학생은 자기 제출물 문서를 읽을 권한이 이미 있어서(firestore.rules) sections.*.score 필드
// 자체를 서버 단에서 숨길 수는 없다 — aiFlags/pasteCount 등 기존 교사 전용 필드들과 같은
// 전제. scoreReleased는 어디까지나 "학생 화면 UI가 점수를 보여줄지"를 결정하는 값이고,
// 문서 자체의 필드 단위 보안은 아니다(devtools로 직접 열어보면 비공개여도 값은 있다).

/**
 * 문항별 점수 저장(부분 저장 가능 — 아직 안 매긴 문항은 sectionScores에서 빼고 부르면 된다).
 * @param {string} subId
 * @param {Record<string, number|null>} sectionScores {sectionId: score}
 */
export async function saveGrading(subId, sectionScores) {
  const updates = {}
  for (const [sectionId, score] of Object.entries(sectionScores)) {
    updates[`sections.${sectionId}.score`] = score
  }
  updates.totalScore = Object.values(sectionScores).reduce((sum, s) => sum + (Number(s) || 0), 0)
  updates.gradedAt = serverTimestamp()
  updates.gradedBy = auth.currentUser?.uid || ''
  updates.updatedAt = serverTimestamp()
  await updateDoc(doc(db, 'essaySubmissions', subId), updates)
}

/**
 * 문항 하나의 채점 저장(채점 화면 pages/admin/GradingPage.jsx) — 점수·고른 기준과 총점을 함께 쓴다.
 * @param {string} subId
 * @param {string} sectionId
 * @param {{score:number|null, checks:string[]}} grade score가 null이면 미채점으로 되돌린다
 * @param {number|null} totalScore 이 점수를 반영한 총점
 * @param {object|null} [reason] 이미 이유까지 공개한 제출물이면 바뀐 채점 이유(없으면 null). 공개 전이면 넘기지 않는다
 */
export async function saveSectionGrade(subId, sectionId, grade, totalScore, reason) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    [`sections.${sectionId}.score`]: grade.score,
    [`sections.${sectionId}.scoreChecks`]: grade.checks,
    ...(reason !== undefined && { [`gradeReasons.${sectionId}`]: reason || deleteField() }),
    totalScore,
    gradedAt: serverTimestamp(),
    gradedBy: auth.currentUser?.uid || '',
    updatedAt: serverTimestamp()
  })
}

/**
 * 채점 결과를 학생 화면에 보여줄지 켜고 끈다. 저장(saveGrading)과 별개 동작 — 교사가 채점을 다 마치기
 * 전까지는 저장만 하고 공개하지 않을 수 있게 분리했다. 화면에서는 services/gradeRelease.js를 통해 부른다.
 * @param {Array<{id:string, reasons:object|null}>} entries reasons = 문항 id → 채점 이유. null이면 이유를 지운다
 * @param {boolean} released
 */
export async function releaseScores(entries, released) {
  if (entries.length === 0) return
  const batch = writeBatch(db)
  for (const { id, reasons } of entries) {
    batch.update(doc(db, 'essaySubmissions', id), { scoreReleased: released, gradeReasons: reasons || deleteField(), updatedAt: serverTimestamp() })
  }
  await batch.commit()
}

/** 결과 메일을 보낸 횟수와 시각 — 같은 학생에게 또 보내지 않게 발송 창에 보여 준다. */
export async function recordResultMail(subId) {
  await updateDoc(doc(db, 'essaySubmissions', subId), { 'resultMail.count': increment(1), 'resultMail.lastAt': serverTimestamp() })
}

/**
 * 배정별 제출물 실시간 구독 (교사 대시보드용)
 * @param {string} assignmentId
 * @param {function} callback
 * @param {string} [teacherUid] super_admin이 아닌 teacher가 부를 땐 반드시 넘겨야 한다 —
 *   firestore.rules의 list 규칙이 "teacherUid == 내 uid"를 증명 가능한 쿼리로 요구한다
 *   (규칙이 문서 하나하나가 아니라 쿼리 자체의 where절을 보고 통과 여부를 정하기 때문).
 * @returns {function} unsubscribe
 */
// 배정을 만든 교사가 학생 화면을 열어 보면 생기는 제출물 — 학생이 아니므로 어느 목록에도 넣지 않는다
const isOwnPreview = s => Boolean(s.teacherUid) && s.studentUid === s.teacherUid

export function subscribeSubmissions(assignmentId, callback, teacherUid) {
  const clauses = [where('assignmentId', '==', assignmentId)]
  if (teacherUid) clauses.push(where('teacherUid', '==', teacherUid))
  const q = query(collection(db, 'essaySubmissions'), ...clauses)
  return onSnapshot(q, (snap) => {
    const items = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(s => !isOwnPreview(s))
      .sort((a, b) => (a.studentName || '').localeCompare(b.studentName || '', 'ko'))
    // 명단에서 제외한 학생은 대시보드·채점·인쇄·메일 어디에도 나오지 않게 여기서 거른다
    callback(items.filter(s => !s.excluded), items.filter(s => s.excluded))
  }, (err) => {
    console.error('제출물 구독 실패:', err)
    callback([], [])
  })
}

/** 한 번만 읽는 제출물 목록(교사) — 제외한 학생·교사 미리보기는 뺀다. 반별 성적표처럼 여러 배정을 모을 때 쓴다. */
export async function listSubmissionsOnce(assignmentId, teacherUid) {
  const snap = await getDocs(query(collection(db, 'essaySubmissions'), where('assignmentId', '==', assignmentId), where('teacherUid', '==', teacherUid)))
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => !isOwnPreview(s) && !s.excluded)
}

/**
 * 잘못 들어온 학생을 이 배정에서 빼거나 되돌린다. 다른 반 평가에 답을 쓴 경우일 수 있어 답안은 지우지 않는다.
 * 되돌릴 때 필드를 지우지 않고 false로 두는 것은, 학생 화면이 바뀐 값을 합쳐서 반영하기 때문이다.
 */
export async function setSubmissionExcluded(subId, excluded) {
  await updateDoc(doc(db, 'essaySubmissions', subId), { excluded, updatedAt: serverTimestamp() })
}

/**
 * 두 계정으로 쓴 답안 합치기(utils/mergeSubmissions.js buildMerge 결과) — 학교 계정 제출물을 고치고 개인 계정 제출물은 제외한다.
 * 둘을 한 번에 쓴다(하나만 바뀌는 일이 없게).
 * @param {string} schoolSubId
 * @param {string} personalSubId
 * @param {object} set buildMerge().set
 */
export async function mergeSubmissionInto(schoolSubId, personalSubId, set) {
  const batch = writeBatch(db)
  batch.update(doc(db, 'essaySubmissions', schoolSubId), { ...set, updatedAt: serverTimestamp() })
  batch.update(doc(db, 'essaySubmissions', personalSubId), { excluded: true, mergedInto: schoolSubId, updatedAt: serverTimestamp() })
  await batch.commit()
}

/**
 * 합치기 되돌리기 — 학교 계정 제출물을 원래 값으로(buildUnmerge), 개인 계정 제출물은 다시 목록으로.
 * @param {string} schoolSubId
 * @param {string} personalSubId
 * @param {{set: object, del: string[]}} plan buildUnmerge 결과
 */
export async function unmergeSubmission(schoolSubId, personalSubId, plan) {
  const batch = writeBatch(db)
  const patch = { ...plan.set, updatedAt: serverTimestamp() }
  for (const path of plan.del) patch[path] = deleteField()
  batch.update(doc(db, 'essaySubmissions', schoolSubId), patch)
  batch.update(doc(db, 'essaySubmissions', personalSubId), { excluded: false, mergedInto: deleteField(), updatedAt: serverTimestamp() })
  await batch.commit()
}

/**
 * 교사 강제 제출(부정행위 적발 등). 학생 화면은 subscribeSubmission으로 이 변화를 바로 받아
 * 잠기고, 제출 내용은 학생이 마지막으로 자동저장한 내용 그대로다(자동저장 간격 0.7초). 잠긴
 * 뒤 학생 쪽에서 오는 쓰기는 firestore.rules(status != 'submitted')가 막는다.
 * @param {string} subId
 */
export async function forceSubmitSubmission(subId) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    status: 'submitted',
    forceSubmitted: true,
    forceSubmittedBy: auth.currentUser?.uid || '',
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
}

/**
 * 학생 본인 제출물 실시간 구독 — 학생 작성 화면이 교사의 강제 제출·재열기·점수 공개를
 * 새로고침 없이 반영하는 데 쓴다.
 * @param {string} subId
 * @param {function(object|null): void} callback
 * @returns {function} unsubscribe
 */
export function subscribeSubmission(subId, callback) {
  return onSnapshot(doc(db, 'essaySubmissions', subId), (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null)
  }, (err) => console.error('제출물 구독 실패:', err))
}

// ─── 교사 메모(essayTeacherMemos) ─────────────────────────────────
// 문서 ID = 제출물 ID. 학생은 읽을 수 없다(firestore.rules).

/**
 * 메모 저장(덮어쓰기)
 * @param {object} submission 대상 제출물(id/assignmentId/studentUid/teacherUid 사용)
 * @param {string} memo
 */
export async function saveTeacherMemo(submission, memo) {
  await setDoc(doc(db, 'essayTeacherMemos', submission.id), {
    assignmentId: submission.assignmentId,
    studentUid: submission.studentUid,
    teacherUid: auth.currentUser?.uid || '',
    memo,
    updatedAt: serverTimestamp()
  })
}

/**
 * 한 배정의 교사 메모 실시간 구독 — {제출물 ID: 메모 문자열}
 * @param {string} assignmentId
 * @param {string} teacherUid 규칙상 본인 teacherUid 조건이 쿼리에 있어야 한다
 * @param {function(Record<string, string>): void} callback
 * @returns {function} unsubscribe
 */
export function subscribeTeacherMemos(assignmentId, teacherUid, callback) {
  const q = query(
    collection(db, 'essayTeacherMemos'),
    where('assignmentId', '==', assignmentId),
    where('teacherUid', '==', teacherUid)
  )
  return onSnapshot(q, (snap) => {
    callback(Object.fromEntries(snap.docs.map(d => [d.id, d.data().memo || ''])))
  }, (err) => {
    console.error('교사 메모 구독 실패:', err)
    callback({})
  })
}

/**
 * 제출물 단건 조회
 * @param {string} subId
 * @returns {Promise<object|null>}
 */
export async function getSubmission(subId) {
  const snap = await getDoc(doc(db, 'essaySubmissions', subId))
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() }
}

// ─── 작성 로그 (리플레이용) ─────────────────────────────────────
//
// essay 타입은 이벤트에 sectionId가 없다 — 지금까지처럼 제출물 최상위 카운터를 올린다.
// structured 타입은 이벤트마다 sectionId가 실려 온다 — 그 섹션의 카운터(sections.{id}.*)만
// dot-path로 올린다. 한 배치 안에 여러 섹션 이벤트가 섞일 수 있어(학생이 짧은 시간에
// 섹션을 오가며 입력) 섹션별로 개수를 모아 각각 increment한다.

/** events에 sectionId가 하나라도 있으면 {sectionId: count} 맵을, 없으면 null을 돌려준다. */
function countBySection(events) {
  const counts = {}
  let found = false
  for (const e of events) {
    if (e.sectionId) {
      found = true
      counts[e.sectionId] = (counts[e.sectionId] || 0) + 1
    }
  }
  return found ? counts : null
}

/**
 * input 이벤트 배치 저장 + 누적 카운트 갱신
 * @param {string} subId
 * @param {Array<{t:number, value:string, selStart:number, inputType:string, sectionId?:string}>} events
 */
export async function appendInputLogBatch(subId, events) {
  const batch = writeBatch(db)
  const logRef = doc(collection(db, 'essaySubmissions', subId, 'inputLogs'))
  batch.set(logRef, { events, createdAt: serverTimestamp() })

  const subRef = doc(db, 'essaySubmissions', subId)
  const bySection = countBySection(events)
  if (bySection) {
    const updates = {}
    for (const [sectionId, count] of Object.entries(bySection)) {
      updates[`sections.${sectionId}.inputEventCount`] = increment(count)
    }
    batch.update(subRef, updates)
  } else {
    batch.update(subRef, { inputEventCount: increment(events.length) })
  }
  await batch.commit()
}

/**
 * keydown 이벤트 배치 저장(타이밍 전용, 값은 저장 안 함) + 누적 카운트 갱신
 * @param {string} subId
 * @param {Array<{t:number, k:string, sectionId?:string}>} events
 */
export async function appendKeydownLogBatch(subId, events) {
  const batch = writeBatch(db)
  const logRef = doc(collection(db, 'essaySubmissions', subId, 'keydownLogs'))
  batch.set(logRef, { events, createdAt: serverTimestamp() })

  const subRef = doc(db, 'essaySubmissions', subId)
  const bySection = countBySection(events)
  if (bySection) {
    const updates = {}
    for (const [sectionId, count] of Object.entries(bySection)) {
      updates[`sections.${sectionId}.keydownCount`] = increment(count)
    }
    batch.update(subRef, updates)
  } else {
    batch.update(subRef, { keydownCount: increment(events.length) })
  }
  await batch.commit()
}

/**
 * 붙여넣기 이벤트 1건 저장 + 누적 카운트 갱신 (붙여넣기 자체는 막지 않음, 기록만)
 * @param {string} subId
 * @param {{t:number, text:string, charCount:number, cursorPos:number, resultingLength:number, sectionId?:string}} event
 */
export async function addPasteLog(subId, event) {
  const truncatedText = (event.text || '').slice(0, 5000)
  const batch = writeBatch(db)
  const logRef = doc(collection(db, 'essaySubmissions', subId, 'pasteLogs'))
  batch.set(logRef, { ...event, text: truncatedText, createdAt: serverTimestamp() })

  const subRef = doc(db, 'essaySubmissions', subId)
  if (event.sectionId) {
    batch.update(subRef, {
      [`sections.${event.sectionId}.pasteCount`]: increment(1),
      [`sections.${event.sectionId}.pastedCharTotal`]: increment(event.charCount || 0)
    })
  } else {
    batch.update(subRef, {
      pasteCount: increment(1),
      pastedCharTotal: increment(event.charCount || 0)
    })
  }
  await batch.commit()
}

/**
 * 필기 변화 이벤트 배치 저장(utils/inkLog.js) — 작성 과정 재생에서 필기를 다시 그리는 데 쓴다
 * @param {string} subId
 * @param {Array<{t:number, sectionId:string, layer:string, add?:Array, remove?:string[], w?:number}>} events
 */
export async function appendInkLogBatch(subId, events) {
  await addDoc(collection(db, 'essaySubmissions', subId, 'inkLogs'), { events, createdAt: serverTimestamp() })
}

/**
 * 리플레이용 전체 로그 조회 — input/keydown/paste 서브컬렉션을 모두 읽어
 * 각 이벤트를 t 기준 하나의 타임라인으로 병합해 반환
 * @param {string} subId
 * @returns {Promise<{inputEvents: Array, keydownEvents: Array, pasteEvents: Array}>}
 */
export async function getReplayLogs(subId) {
  const [inputSnap, keydownSnap, pasteSnap, inkSnap] = await Promise.all([
    getDocs(collection(db, 'essaySubmissions', subId, 'inputLogs')),
    getDocs(collection(db, 'essaySubmissions', subId, 'keydownLogs')),
    getDocs(collection(db, 'essaySubmissions', subId, 'pasteLogs')),
    getDocs(collection(db, 'essaySubmissions', subId, 'inkLogs'))
  ])

  const inputEvents = inputSnap.docs
    .flatMap(d => d.data().events || [])
    .sort((a, b) => a.t - b.t)

  const keydownEvents = keydownSnap.docs
    .flatMap(d => d.data().events || [])
    .sort((a, b) => a.t - b.t)

  const pasteEvents = pasteSnap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.t - b.t)

  const inkEvents = inkSnap.docs
    .flatMap(d => d.data().events || [])
    .sort((a, b) => a.t - b.t)

  return { inputEvents, keydownEvents, pasteEvents, inkEvents }
}

// ─── 화면 이탈 기록 (제한시간 평가 전용, hooks/useFocusGuard.js) ─────────────
//
// 이탈하는 "순간"에 제출물 문서의 leaveCount를 올린다 — 교사 대시보드가 subscribeSubmissions로
// 바로 알아채게 하기 위함(탭이 백그라운드로 가도 이미 요청한 쓰기는 큐에 남아 결국 전송된다).
// 돌아왔을 때 지속시간까지 포함한 상세 기록을 focusEvents 서브컬렉션에 남긴다.

/**
 * @param {string} subId
 * @param {'hidden'|'blur'|'fullscreen_exit'} type
 */
export async function recordLeaveStart(subId, type) {
  await updateDoc(doc(db, 'essaySubmissions', subId), {
    leaveCount: increment(1),
    lastLeftAt: serverTimestamp(),
    lastLeaveType: type
  })
}

/**
 * @param {string} subId
 * @param {{type: string, leftAt: number, returnedAt: number, durationMs: number}} event 시각은 ms(서버 보정)
 */
export async function recordLeaveEnd(subId, event) {
  const batch = writeBatch(db)
  batch.set(doc(collection(db, 'essaySubmissions', subId, 'focusEvents')), { ...event, createdAt: serverTimestamp() })
  batch.update(doc(db, 'essaySubmissions', subId), { leaveTotalMs: increment(Math.max(0, Math.round(event.durationMs || 0))) })
  await batch.commit()
}

/** 학생의 접속 환경(전체화면/설치 앱/일반 브라우저)을 기록한다. */
export async function recordDisplayMode(subId, displayMode) {
  await updateDoc(doc(db, 'essaySubmissions', subId), { displayMode })
}

/**
 * @param {string} subId
 * @returns {Promise<Array<{type:string, leftAt:number, returnedAt:number, durationMs:number}>>} 시간순
 */
export async function getFocusEvents(subId) {
  const snap = await getDocs(collection(db, 'essaySubmissions', subId, 'focusEvents'))
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.leftAt || 0) - (b.leftAt || 0))
}

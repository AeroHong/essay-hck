// 채점 되돌리기(Z) 기록 — 새로 고치거나 나갔다 와도 이어지게 교사의 이 브라우저에만 둔다(이름 없이 제출물 id와 점수만).
// 항목: { subId, secId, before: 채점 전, after: 채점 후 }  채점 = { score, checks }
const MAX_ENTRIES = 500
const storageKey = assignmentId => `essayGradeHistory:${assignmentId}`
const same = (a, b) => (a?.score ?? null) === (b?.score ?? null) && JSON.stringify(a?.checks || []) === JSON.stringify(b?.checks || [])

export function loadGradeHistory(assignmentId) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(assignmentId)))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

export function storeGradeHistory(assignmentId, history) {
  try {
    localStorage.setItem(storageKey(assignmentId), JSON.stringify(history.slice(-MAX_ENTRIES)))
  } catch (err) {
    console.warn('되돌리기 기록을 이 브라우저에 보관하지 못했습니다:', err)
  }
}

/**
 * 이 학생·문항의 가장 최근 기록 위치. 지금 점수가 그 기록의 결과와 다르면(다른 화면이나 컴퓨터에서 고침)
 * 엉뚱한 점수로 돌아가지 않게 -1을 돌려준다.
 */
export function findUndoIndex(history, subId, secId, grade) {
  const index = history.findLastIndex(h => h.subId === subId && h.secId === secId)
  return index >= 0 && same(history[index].after, grade) ? index : -1
}

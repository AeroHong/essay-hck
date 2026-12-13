import { useEffect, useMemo, useState } from 'react'
import { subscribeTeamResults } from '../services/teamResults.js'
import { useDataPlacements } from './useDataPlacements.js'

/**
 * 교사 화면용: 학생마다 그 학생 모둠의 실험 결과(essayTeamResults) — {studentUid: result}.
 * 학생의 반·모둠은 useDataPlacements로 찾는다(학생 화면과 같은 규칙).
 * @param {string} assignmentId
 * @param {boolean} enabled 실험 도구 + 공동 데이터를 쓰는 배정일 때만
 * @param {Array<{uid: string, email?: string, name?: string}>} students
 */
export function useTeamExperimentResults(assignmentId, enabled, students) {
  const [results, setResults] = useState({})
  const { placements } = useDataPlacements(assignmentId, enabled, students)

  useEffect(() => {
    if (!enabled) return
    return subscribeTeamResults(assignmentId, setResults)
  }, [enabled, assignmentId])

  return useMemo(() => {
    if (!enabled) return {}
    const map = {}
    for (const [uid, place] of Object.entries(placements)) {
      const r = results[`${place.set.id}__${place.team}`]
      if (r) map[uid] = r
    }
    return map
  }, [enabled, results, placements])
}

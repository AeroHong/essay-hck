import { useEffect, useMemo, useState } from 'react'
import { subscribeDataSets } from '../services/dataSets.js'
import { subscribeTeamResults } from '../services/teamResults.js'
import { findPlacement } from '../utils/dataCollection.js'
import { splitStudentIdentity } from '../utils/studentIdentity.js'
import { emailHash } from '../utils/emailHash.js'

/**
 * 교사 화면용: 학생마다 그 학생 모둠의 실험 결과(essayTeamResults) — {studentUid: result}.
 * 공동 데이터 명단에서 이메일 해시 > 학번 > 이름으로 학생의 반·모둠을 찾는다(학생 화면과 같은 규칙).
 * @param {string} assignmentId
 * @param {boolean} enabled 실험 도구 + 공동 데이터를 쓰는 배정일 때만
 * @param {Array<{uid: string, email?: string, name?: string}>} students
 */
export function useTeamExperimentResults(assignmentId, enabled, students) {
  const [sets, setSets] = useState([])
  const [results, setResults] = useState({})
  const [hashes, setHashes] = useState({})

  useEffect(() => {
    if (!enabled) return
    return subscribeDataSets(assignmentId, list => setSets(list || []))
  }, [enabled, assignmentId])
  useEffect(() => {
    if (!enabled) return
    return subscribeTeamResults(assignmentId, setResults)
  }, [enabled, assignmentId])

  const emailsKey = (students || []).map(s => `${s.uid}:${(s.email || '').toLowerCase()}`).join('|')
  useEffect(() => {
    if (!enabled) return
    let alive = true
    Promise.all((students || []).map(async s => [s.uid, s.email ? await emailHash(s.email).catch(() => '') : '']))
      .then(pairs => { if (alive) setHashes(Object.fromEntries(pairs)) })
    return () => { alive = false }
    // emailsKey가 학생 목록이 실제로 바뀌었는지를 대신한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, emailsKey])

  return useMemo(() => {
    if (!enabled) return {}
    const map = {}
    for (const s of students || []) {
      const { studentNo, name } = splitStudentIdentity(s.name || '')
      const place = findPlacement(sets, { no: studentNo, name, emailHash: hashes[s.uid] || '' })
      const r = place && results[`${place.set.id}__${place.team}`]
      if (r) map[s.uid] = r
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sets, results, hashes, emailsKey])
}

import { useEffect, useMemo, useState } from 'react'
import { subscribeDataSets } from '../services/dataSets.js'
import { findPlacement } from '../utils/dataCollection.js'
import { splitStudentIdentity } from '../utils/studentIdentity.js'
import { emailHash } from '../utils/emailHash.js'

/**
 * 교사 화면용: 학생마다 공동 데이터의 반·모둠 — 명단에서 이메일 해시 > 학번 > 이름으로 찾는다(학생 화면과 같은 규칙).
 * 학생이 명단에 없어 자기 기기에서 직접 고른 자리는 교사 화면에서 알 수 없다.
 * @param {string} assignmentId
 * @param {boolean} enabled 공동 데이터를 쓰는 배정일 때만
 * @param {Array<{uid: string, email?: string, name?: string}>} students
 * @returns {{sets: Array<object>, placements: Object<string, {set: object, team: number}>}}
 */
export function useDataPlacements(assignmentId, enabled, students) {
  const [sets, setSets] = useState([])
  const [hashes, setHashes] = useState({})

  useEffect(() => {
    if (!enabled) return
    return subscribeDataSets(assignmentId, list => setSets(list || []))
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
    if (!enabled) return { sets: [], placements: {} }
    const placements = {}
    for (const s of students || []) {
      const { studentNo, name } = splitStudentIdentity(s.name || '')
      const place = findPlacement(sets, { no: studentNo, name, emailHash: hashes[s.uid] || '' })
      if (place) placements[s.uid] = place
    }
    return { sets, placements }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sets, hashes, emailsKey])
}

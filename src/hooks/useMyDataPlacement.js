import { useEffect, useMemo, useState } from 'react'
import { subscribeDataSets } from '../services/dataSets.js'
import { findMember } from '../utils/dataCollection.js'
import { splitStudentIdentity } from '../utils/studentIdentity.js'
import { emailHash } from '../utils/emailHash.js'

/**
 * 학생 본인의 공동 데이터 자리(반·모둠) — 데이터 세트들의 모둠 명단에서 학번(없으면 이름)으로 찾고,
 * 못 찾으면 학생이 직접 고른 값(이 기기 localStorage)을 쓴다. 입력 화면과 보고서의 공동 데이터 섹션이 같이 쓴다.
 * @returns {{sets: Array|null, placement: {set, team, source}|null, me, choose, clearChoice}}
 */
export function useMyDataPlacement(assignmentId, user, userInfo) {
  const [sets, setSets] = useState(null)
  const choiceKey = `essay-data-team:${assignmentId}:${user?.uid}`
  const [choice, setChoice] = useState(() => {
    try { return JSON.parse(localStorage.getItem(choiceKey) || 'null') } catch { return null }
  })

  // Classroom 명단으로 만든 반은 이메일 해시로 찾는다(이름 형식과 상관없이 정확)
  const [myHash, setMyHash] = useState('')
  useEffect(() => {
    let alive = true
    emailHash(user?.email).then(h => { if (alive) setMyHash(h) }).catch(() => {})
    return () => { alive = false }
  }, [user?.email])

  useEffect(() => subscribeDataSets(assignmentId, list => setSets(list || [])), [assignmentId])

  const displayName = userInfo?.name || user?.displayName || ''
  const me = useMemo(() => {
    const { studentNo, name } = splitStudentIdentity(displayName)
    return { no: studentNo, name, displayName, emailHash: myHash }
  }, [displayName, myHash])

  const placement = useMemo(() => {
    if (!sets) return null
    for (const s of sets) {
      const m = findMember(s.members, me)
      if (m?.team) return { set: s, team: m.team, source: 'roster' }
    }
    if (choice) {
      const s = sets.find(x => x.id === choice.setId)
      if (s && choice.team) return { set: s, team: choice.team, source: 'choice' }
    }
    return null
  }, [sets, me, choice])

  function choose(setId, team) {
    const next = { setId, team }
    setChoice(next)
    try { localStorage.setItem(choiceKey, JSON.stringify(next)) } catch { /* 저장 안 돼도 이번 화면에서는 씀 */ }
  }
  function clearChoice() {
    setChoice(null)
    try { localStorage.removeItem(choiceKey) } catch { /* 무시 */ }
  }

  return { sets, placement, me, choose, clearChoice }
}

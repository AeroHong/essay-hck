import { useEffect, useMemo, useState } from 'react'
import { subscribeDataSets } from '../services/dataSets.js'
import { findMember } from '../utils/dataCollection.js'
import { splitStudentIdentity } from '../utils/studentIdentity.js'
import { emailHash } from '../utils/emailHash.js'

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}
function writeJson(key, value) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch { /* 저장 안 돼도 이번 화면에서는 씀 */ }
}

/**
 * 학생 본인의 공동 데이터 자리(반·모둠) — 데이터 세트들의 모둠 명단에서 이메일 해시 > 학번 > 이름으로 찾고,
 * 못 찾으면 학생이 직접 고른 값(이 기기 localStorage)을 쓴다. 입력 화면과 보고서의 공동 데이터 섹션이 같이 쓴다.
 *
 * 교사 계정(teacher·super_admin)은 학생 화면을 확인하는 용도라 명단과 상관없이 아무 반·모둠이나 골라 볼 수 있다
 * (source 'preview'). 고른 값은 이 기기에 기억해 입력 화면과 보고서 섹션이 같은 모둠을 보여 준다.
 * @returns {{sets, placement: {set, team, source}|null, me, choose, clearChoice, isStaff, setPreview}}
 */
export function useMyDataPlacement(assignmentId, user, userInfo, userRole) {
  const [sets, setSets] = useState(null)
  const isStaff = userRole === 'teacher' || userRole === 'super_admin'
  const choiceKey = `essay-data-team:${assignmentId}:${user?.uid}`
  const previewKey = `essay-data-preview:${assignmentId}:${user?.uid}`
  const [choice, setChoice] = useState(() => readJson(choiceKey))
  const [preview, setPreviewState] = useState(() => readJson(previewKey))

  // Classroom 명단으로 만든 반은 이메일 해시로 찾는다(이름 형식과 상관없이 정확)
  const [myHash, setMyHash] = useState('')
  useEffect(() => {
    let alive = true
    emailHash(user?.email).then(h => { if (alive) setMyHash(h) }).catch(() => {})
    return () => { alive = false }
  }, [user?.email])

  // assignmentId를 비워 부르면 구독하지 않는다(공동 데이터를 안 쓰는 배정에서 훅 순서를 지키려고)
  useEffect(() => {
    if (!assignmentId) { setSets(null); return }
    return subscribeDataSets(assignmentId, list => setSets(list || []))
  }, [assignmentId])

  // 다른 탭(입력 화면 ↔ 보고서)에서 교사 미리보기 모둠을 바꾸면 따라간다
  useEffect(() => {
    const onStorage = e => { if (e.key === previewKey) setPreviewState(readJson(previewKey)) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [previewKey])

  const displayName = userInfo?.name || user?.displayName || ''
  const me = useMemo(() => {
    const { studentNo, name } = splitStudentIdentity(displayName)
    return { no: studentNo, name, displayName, emailHash: myHash }
  }, [displayName, myHash])

  const placement = useMemo(() => {
    if (!sets) return null
    if (isStaff) {
      if (!sets.length) return null
      const s = sets.find(x => x.id === preview?.setId) || sets[0]
      return { set: s, team: preview?.setId === s.id && preview?.team ? preview.team : 1, source: 'preview' }
    }
    for (const s of sets) {
      const m = findMember(s.members, me)
      if (m?.team) return { set: s, team: m.team, source: 'roster' }
    }
    if (choice) {
      const s = sets.find(x => x.id === choice.setId)
      if (s && choice.team) return { set: s, team: choice.team, source: 'choice' }
    }
    return null
  }, [sets, me, choice, isStaff, preview])

  function choose(setId, team) {
    const next = { setId, team }
    setChoice(next)
    writeJson(choiceKey, next)
  }
  function clearChoice() {
    setChoice(null)
    writeJson(choiceKey, null)
  }
  function setPreview(setId, team) {
    const next = { setId, team }
    setPreviewState(next)
    writeJson(previewKey, next)
  }

  return { sets, placement, me, choose, clearChoice, isStaff, setPreview }
}

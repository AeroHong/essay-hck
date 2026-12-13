import React, { useEffect, useState } from 'react'
import { getClassroomErrorMessage, getCourseWork, listCourseStudents, listStudentSubmissions, setCourseWorkMaxPoints, setDraftGrade } from '../../services/classroom.js'
import { planClassroomGrades } from '../../utils/classroomGrades.js'
import { maxTotal } from '../../utils/grading.js'

/**
 * 채점 결과를 Classroom 과제의 '임시 점수'로 보내기. 수업(게시한 과제)마다 학생 명단·제출 칸을 불러와
 * 보낼 점수를 미리 보여 주고, 누르면 보낸다. 학생에게는 교사가 Classroom에서 '반환'해야 보인다.
 * @param {{assignment: object, template: object, submissions: Array<object>, emailOf: (sub)=>string, absentScores: object, onClose: ()=>void}} props
 *   submissions는 제외하지 않은 답안
 */
export default function ClassroomGradeDialog({ assignment, template, classrooms, submissions, emailOf, absentScores, onClose }) {
  const max = maxTotal(template)
  const [courses, setCourses] = useState(null) // [{courseId, courseName, courseWorkId, maxPoints, rows, error}]
  const [sending, setSending] = useState(false)
  const [progress, setProgress] = useState(null) // {done, total, failed: []}

  async function load() {
    setCourses(null)
    const list = await Promise.all(classrooms.filter(c => c.courseWorkId).map(async c => {
      const base = { courseId: c.courseId, courseName: c.courseName || '수업', courseWorkId: c.courseWorkId }
      try {
        const [work, students, slots] = await Promise.all([
          getCourseWork(c.courseId, c.courseWorkId),
          listCourseStudents(c.courseId),
          listStudentSubmissions(c.courseId, c.courseWorkId)
        ])
        const rows = planClassroomGrades({ students, slots, submissions, emailOf, absentScores, assignment, template })
        return { ...base, maxPoints: work.maxPoints ?? null, rows }
      } catch (err) {
        console.error('Classroom 점수 정보 조회 실패:', err)
        return { ...base, error: getClassroomErrorMessage(err, '조회') }
      }
    }))
    setCourses(list)
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toSend = (courses || []).flatMap(c => (c.rows || []).filter(r => !r.skip).map(r => ({ course: c, row: r })))
  const fixMax = (courses || []).filter(c => c.rows && c.maxPoints !== max)

  async function send() {
    const lines = [
      `Classroom ${toSend.length}명에게 임시 점수를 넣을까요?`,
      fixMax.length ? `만점이 ${max}점이 아닌 과제 ${fixMax.length}개는 만점을 ${max}점으로 바꿉니다.` : '',
      '임시 점수는 학생에게 보이지 않습니다. Classroom에서 학생을 골라 "반환"하면 확정 점수로 공개됩니다.'
    ].filter(Boolean)
    if (!window.confirm(lines.join('\n\n'))) return
    setSending(true)
    const failed = []
    let done = 0
    setProgress({ done, total: toSend.length, failed })
    for (const c of fixMax) {
      try {
        await setCourseWorkMaxPoints(c.courseId, c.courseWorkId, max)
      } catch (err) {
        console.error('만점 바꾸기 실패:', err)
        failed.push(`${c.courseName} 만점: ${getClassroomErrorMessage(err, '게시')}`)
      }
    }
    for (const { course, row } of toSend) {
      try {
        await setDraftGrade(course.courseId, course.courseWorkId, row.slotId, row.score)
      } catch (err) {
        console.error('Classroom 점수 넣기 실패:', err)
        failed.push(`${row.name}: ${getClassroomErrorMessage(err, '게시')}`)
      }
      done += 1
      setProgress({ done, total: toSend.length, failed: [...failed] })
    }
    setSending(false)
    await load()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4" onMouseDown={e => { if (e.target === e.currentTarget && !sending) onClose() }}>
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-5 shadow-2xl" role="dialog" aria-modal="true">
        <p className="text-sm font-bold text-gray-900">🎓 Classroom에 점수 보내기</p>
        <p className="mt-0.5 text-xs text-gray-500">
          다 채점한 학생의 총점(기본점수 반영)과 미참여 점수를 Classroom 과제의 <b>임시 점수</b>로 넣습니다. 만점 {max}점.
          학생에게는 Classroom에서 <b>반환</b>해야 보입니다.
        </p>

        <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto">
          {!courses && <div className="flex justify-center py-10"><div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" /></div>}
          {courses?.length === 0 && <p className="py-8 text-center text-sm text-gray-400">이 배정을 게시한 Classroom 과제가 없습니다.</p>}
          {courses?.map(c => (
            <section key={c.courseId}>
              <p className="mb-1 flex flex-wrap items-baseline gap-2 text-sm font-semibold text-gray-800">
                {c.courseName}
                {c.rows && <span className="text-xs font-normal text-gray-500">보낼 학생 {c.rows.filter(r => !r.skip).length}명 · 과제 만점 {c.maxPoints ?? '없음'}{c.maxPoints !== max && <span className="text-amber-700"> → {max}점으로 바꿈</span>}</span>}
              </p>
              {c.error ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {c.error}
                  <span className="mt-1 block text-red-600/80">이 앱으로 게시한 과제만 점수를 넣을 수 있습니다. Classroom에서 직접 만든 과제는 점수를 바꿀 수 없어요.</span>
                </p>
              ) : (
                <div className="overflow-hidden rounded-lg border border-gray-200">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="bg-gray-50 text-gray-500">
                      <tr><th className="px-3 py-1.5 text-left font-medium">학생</th><th className="px-3 py-1.5 text-right font-medium">Classroom 지금</th><th className="px-3 py-1.5 text-right font-medium">보낼 점수</th><th className="px-3 py-1.5 text-left font-medium" /></tr>
                    </thead>
                    <tbody>
                      {c.rows.map(r => (
                        <tr key={r.userId} className="border-t border-gray-100">
                          <td className="px-3 py-1.5 text-gray-800">{r.name}</td>
                          <td className="px-3 py-1.5 text-right text-gray-500">{r.current ?? '—'}</td>
                          <td className={`px-3 py-1.5 text-right font-semibold ${r.skip ? 'text-gray-300' : 'text-red-600'}`}>{r.score ?? '—'}</td>
                          <td className={`px-3 py-1.5 ${r.skip ? 'text-gray-400' : 'text-indigo-600'}`}>{r.skip || '보냄'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>

        {progress && (
          <div className="mt-3 text-xs" role="status">
            <p className="text-gray-600">{sending ? `보내는 중… ${progress.done}/${progress.total}` : `${progress.total - progress.failed.filter(f => !f.includes(' 만점:')).length}명 보냈습니다.`}</p>
            {progress.failed.length > 0 && <ul className="mt-1 max-h-24 overflow-y-auto text-red-600">{progress.failed.map(f => <li key={f}>{f}</li>)}</ul>}
          </div>
        )}

        <div className="mt-3 flex items-center justify-end gap-2">
          <button onClick={onClose} disabled={sending} className="px-3 py-2 text-sm text-gray-500">닫기</button>
          <button onClick={send} disabled={sending || !toSend.length || !(max > 0)} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">
            {sending ? '보내는 중…' : toSend.length ? `임시 점수 보내기 (${toSend.length}명)` : '보낼 점수 없음'}
          </button>
        </div>
      </div>
    </div>
  )
}

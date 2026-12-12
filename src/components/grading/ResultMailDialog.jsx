import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { connectGmail, gmailSender, sendGmail } from '../../services/gmail.js'
import { releaseGrades } from '../../services/gradeRelease.js'
import { loadRubrics, recordAbsentMail } from '../../services/rubrics.js'
import { recordResultMail } from '../../services/essay.js'
import { showsGradeReasons } from '../../utils/grading.js'
import { buildRawMail, buildResultMail, mailBlockReason, markCid, resultOf } from '../../utils/resultMail.js'
import { markImage } from './markImage.jsx'

const primaryBtn = 'rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40'
const secondaryBtn = 'rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-40'
const linkBtn = 'text-indigo-600 hover:underline disabled:opacity-40'
const SEND_INTERVAL_MS = 350 // Gmail이 잠깐 사이에 너무 많이 보낸다고 막지 않게
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const imagesOf = rows => Promise.all(rows.map(async row => ({ cid: markCid(row), url: await markImage(row) })))

/**
 * 메일 본문 미리보기. 일부 브라우저에서 iframe(srcdoc)이 흰 화면으로만 나와 페이지 안에 직접 그린다.
 * shadow DOM이라 이 화면의 CSS와 섞이지 않는다. html은 buildResultMail이 만든 것만 넣는다(값은 모두 이스케이프됨).
 */
function MailPreview({ html }) {
  const hostRef = useRef(null)
  useLayoutEffect(() => {
    const host = hostRef.current
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' })
    root.innerHTML = html
    root.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener' })
  }, [html])
  return <div ref={hostRef} role="region" aria-label="메일 미리보기" tabIndex={0} className="h-[480px] w-full overflow-y-auto rounded-xl border border-gray-200 bg-slate-100" />
}

/**
 * 채점 결과를 학생마다 한 통씩 교사 본인의 Gmail로 보낸다.
 * @param {{assignment:object, template:object, submissions:object[], nameOf:(sub:object)=>string, teacherEmail:string, onClose:()=>void}} props
 */
export default function ResultMailDialog({ assignment, template, submissions, nameOf, teacherEmail, onClose }) {
  const dialogRef = useRef(null)
  const stopRef = useRef(false)
  const [rubrics, setRubrics] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [linkOnly, setLinkOnly] = useState(false)
  const [note, setNote] = useState('')
  const [sender, setSender] = useState(gmailSender)
  const [busy, setBusy] = useState('') // '' | 'connect' | 'test' | 'send'
  const [message, setMessage] = useState(null) // {text, bad}
  const [status, setStatus] = useState({}) // 제출물 id → {ok, text}
  const [previewId, setPreviewId] = useState('')
  const [previewHtml, setPreviewHtml] = useState('')

  const withReasons = showsGradeReasons(assignment)
  const people = useMemo(() => submissions
    .map(sub => ({ sub, name: nameOf(sub), blocked: mailBlockReason(template, sub) || (sub.absent && linkOnly ? '미참여 · 확인할 답안이 없음' : ''), count: sub.resultMail?.count || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko')), [submissions, template, nameOf, linkOnly])
  const ready = people.filter(p => !p.blocked)
  const blocked = people.filter(p => p.blocked)
  const [picked, setPicked] = useState(() => new Set(ready.filter(p => !p.count).map(p => p.sub.id)))
  const chosen = ready.filter(p => picked.has(p.sub.id))
  const shown = ready.find(p => p.sub.id === previewId) || ready[0]
  const sending = busy === 'send'

  useEffect(() => {
    dialogRef.current?.showModal()
    return () => { stopRef.current = true } // 창이 사라지면 남은 메일은 보내지 않는다
  }, [])
  useEffect(() => {
    loadRubrics(assignment).then(setRubrics).catch(err => {
      console.error('채점 기준 불러오기 실패:', err)
      setLoadError('채점 기준을 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.')
    })
  }, [assignment])
  useEffect(() => {
    if (!sending) return undefined
    const warn = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [sending])

  function mailFor(person) {
    const result = linkOnly ? null : resultOf(template, rubrics, person.sub, withReasons, assignment)
    const link = person.sub.absent ? '' : `${window.location.origin}/result/${assignment.id}/${person.sub.studentUid}`
    return { rows: result?.rows || [], ...buildResultMail({ title: assignment.title, name: person.name, result, note, link }) }
  }

  useEffect(() => {
    if (!rubrics || !shown) return undefined
    let stale = false
    const mail = mailFor(shown)
    imagesOf(mail.rows)
      .then(images => {
        if (!stale) setPreviewHtml(images.reduce((html, img) => html.split(`cid:${img.cid}`).join(img.url), mail.html))
      })
      .catch(err => {
        console.error('메일 미리보기 실패:', err)
        if (!stale) setLoadError('미리보기를 만들지 못했습니다.')
      })
    return () => { stale = true }
  }, [rubrics, shown?.sub, shown?.name, linkOnly, note, withReasons, assignment.baseScore])

  async function send(person, to) {
    const mail = mailFor(person)
    const images = (await imagesOf(mail.rows)).map(({ cid, url }) => ({ cid, data: url.split(',')[1] }))
    await sendGmail(buildRawMail({ to, subject: mail.subject, html: mail.html, text: mail.text, images }))
  }

  async function connect() {
    setBusy('connect')
    setMessage(null)
    try {
      setSender(await connectGmail(teacherEmail))
    } catch (err) {
      setMessage({ text: err.message, bad: true })
    }
    setBusy('')
  }

  async function sendTest() {
    setBusy('test')
    setMessage(null)
    try {
      await send(shown, sender)
      setMessage({ text: `${sender}(으)로 ${shown.name} 학생의 메일을 시험 삼아 보냈습니다. 받은편지함에서 확인해 보세요.` })
    } catch (err) {
      console.error('테스트 메일 실패:', err)
      setMessage({ text: err.message, bad: true })
    }
    setSender(gmailSender())
    setBusy('')
  }

  /** 고른 학생에게 차례로 보낸다. 결과를 세어 알림 문장으로 돌려준다. */
  async function deliver() {
    let sent = 0
    let failed = 0
    let unsaved = 0
    let halted = ''
    for (const person of chosen) {
      if (stopRef.current) { halted = '중지했습니다.'; break }
      const id = person.sub.id
      try {
        await send(person, person.sub.studentEmail)
      } catch (err) {
        console.error('결과 메일 실패:', err)
        failed += 1
        setStatus(prev => ({ ...prev, [id]: { ok: false, text: err.message } }))
        if (err.stop) { halted = '남은 학생에게는 보내지 않고 멈췄습니다.'; break }
        continue
      }
      sent += 1
      setStatus(prev => ({ ...prev, [id]: { ok: true, text: '보냄' } }))
      setPicked(prev => { const next = new Set(prev); next.delete(id); return next })
      try {
        await (person.sub.absent ? recordAbsentMail(assignment, person.sub.studentEmail) : recordResultMail(id))
      } catch (err) {
        console.error('발송 기록 실패:', err)
        unsaved += 1
      }
      await wait(SEND_INTERVAL_MS)
    }
    const left = chosen.length - sent - failed
    return {
      bad: Boolean(failed || halted || unsaved),
      text: [
        `${sent}명에게 보냈습니다.`,
        failed && `실패 ${failed}명.`,
        left && `아직 보내지 않은 학생 ${left}명.`,
        halted,
        unsaved && `${unsaved}명은 보냈지만 발송 기록을 남기지 못했습니다.`
      ].filter(Boolean).join(' ')
    }
  }

  async function sendAll() {
    const again = chosen.filter(p => p.count).length
    const lines = [
      `${sender} 계정에서 학생 ${chosen.length}명에게 ${linkOnly ? '결과 확인 링크를' : '점수가 담긴 메일을'} 보낼까요?`,
      again && `이미 보낸 학생 ${again}명이 들어 있습니다.`,
      '이 학생들에게는 학생 화면의 점수도 함께 공개됩니다. 보낸 메일은 취소할 수 없습니다.'
    ]
    if (!window.confirm(lines.filter(Boolean).join('\n\n'))) return
    stopRef.current = false
    setBusy('send')
    setMessage(null)
    setStatus({})
    try {
      // 메일의 [내 답안에서 확인하기]를 눌렀을 때 결과가 보여야 하므로 보내기 전에 공개한다
      await releaseGrades({ assignment, template, submissions: chosen.map(p => p.sub).filter(s => !s.absent), released: true })
      setMessage(await deliver())
    } catch (err) {
      console.error('점수 공개 실패:', err)
      setMessage({ text: '점수를 공개하지 못해 메일을 보내지 않았습니다. 다시 시도해 주세요.', bad: true })
    }
    setSender(gmailSender())
    setBusy('')
  }

  const toggle = id => setPicked(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next })
  const allPicked = ready.length > 0 && chosen.length === ready.length

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={e => { if (sending) e.preventDefault() }}
      aria-labelledby="result-mail-title"
      className="m-auto max-h-[92vh] w-[min(1080px,calc(100vw-32px))] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 text-gray-800 shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="result-mail-title" className="text-base font-extrabold text-slate-900">결과 메일 보내기</h2>
          <p className="text-xs text-gray-500">학생마다 따로 한 통씩, 선생님의 Gmail에서 보냅니다.</p>
        </div>
        <button type="button" disabled={sending} onClick={() => dialogRef.current?.close()} className="px-2 text-gray-400 hover:text-gray-700 disabled:opacity-40" aria-label="닫기">✕</button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <fieldset disabled={Boolean(busy)} className="space-y-1.5 text-sm">
            <legend className="mb-1 text-sm font-bold text-gray-700">메일 내용</legend>
            <label className="flex items-center gap-2"><input type="radio" name="mail-kind" checked={!linkOnly} onChange={() => setLinkOnly(false)} />점수와 색연필 표시{withReasons ? ', 채점 이유' : ''}</label>
            <label className="flex items-center gap-2"><input type="radio" name="mail-kind" checked={linkOnly} onChange={() => setLinkOnly(true)} />결과 확인 링크만</label>
          </fieldset>
          <label className="block text-sm font-bold text-gray-700">
            공통 안내말 (선택)
            <textarea
              rows={3}
              value={note}
              disabled={Boolean(busy)}
              onChange={e => setNote(e.target.value)}
              placeholder="예: 모두 수고했어요. 이의 신청은 금요일까지 받습니다."
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="font-bold text-gray-700">받는 학생 {chosen.length}명</span>
              {ready.length > 0 && (
                <button type="button" disabled={Boolean(busy)} onClick={() => setPicked(new Set(allPicked ? [] : ready.map(p => p.sub.id)))} className={`text-xs ${linkBtn}`}>{allPicked ? '모두 빼기' : '모두 고르기'}</button>
              )}
            </div>
            <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
              {ready.map(p => {
                const result = status[p.sub.id]
                return (
                  <li key={p.sub.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${shown === p ? 'bg-indigo-50' : ''}`}>
                    <input type="checkbox" checked={picked.has(p.sub.id)} disabled={Boolean(busy)} onChange={() => toggle(p.sub.id)} aria-label={`${p.name}에게 보내기`} />
                    <button type="button" onClick={() => setPreviewId(p.sub.id)} className="min-w-0 flex-1 text-left" title="이 학생의 메일 미리보기">
                      <span className="block truncate font-medium text-gray-800">{p.name}{p.sub.absent && <span className="ml-1.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[11px] text-orange-700">미참여</span>}</span>
                      <span className="block truncate text-xs text-gray-500">{p.sub.studentEmail}</span>
                    </button>
                    {result
                      ? <span className={`max-w-[50%] text-right text-xs ${result.ok ? 'text-green-700' : 'text-red-600'}`}>{result.text}</span>
                      : p.count > 0 && <span className="whitespace-nowrap text-xs text-gray-500">{p.count}회 보냄</span>}
                  </li>
                )
              })}
              {ready.length === 0 && <li className="px-3 py-4 text-center text-sm text-gray-500">보낼 수 있는 학생이 없습니다. 모든 문항을 채점한 학생과 점수를 준 미참여 학생에게만 보낼 수 있습니다.</li>}
            </ul>
            {blocked.length > 0 && (
              <details className="mt-2 text-xs text-gray-600">
                <summary className="cursor-pointer">보낼 수 없는 학생 {blocked.length}명</summary>
                <ul className="mt-1 space-y-0.5 pl-3">{blocked.map(p => <li key={p.sub.id}>{p.name} · {p.blocked}</li>)}</ul>
              </details>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <p className="mb-1 truncate text-sm font-bold text-gray-700">미리보기{shown ? ` · ${shown.name}` : ''}</p>
          {shown && previewHtml
            ? <MailPreview html={previewHtml} />
            : <div className="flex h-[480px] items-center justify-center rounded-xl border border-gray-200 text-sm text-gray-500">{loadError || (shown ? '불러오는 중…' : '보여 줄 메일이 없습니다.')}</div>}
        </div>
      </div>

      <div className="mt-5 border-t border-gray-100 pt-4">
        <div role="status">
          {sending && <p className="mb-3 text-sm text-gray-700">보내는 중… {Object.keys(status).length}명 처리했습니다. 끝날 때까지 창을 닫지 마세요.</p>}
          {message && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${message.bad ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}>{message.text}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 truncate text-xs text-gray-600">
            {sender
              ? <>보내는 계정: <b>{sender}</b> <button type="button" disabled={Boolean(busy)} onClick={connect} className={`ml-1 ${linkBtn}`}>바꾸기</button></>
              : '처음 한 번 구글에서 "이메일 보내기"를 허용해야 합니다.'}
          </p>
          <div className="flex gap-2">
            {sending
              ? <button type="button" onClick={() => { stopRef.current = true }} className={secondaryBtn}>중지</button>
              : sender
                ? <>
                    <button type="button" disabled={Boolean(busy) || !rubrics || !shown} onClick={sendTest} className={secondaryBtn}>{busy === 'test' ? '보내는 중…' : '나에게 테스트'}</button>
                    <button type="button" disabled={Boolean(busy) || !rubrics || !chosen.length} onClick={sendAll} className={primaryBtn}>{chosen.length}명에게 보내기</button>
                  </>
                : <button type="button" disabled={Boolean(busy)} onClick={connect} className={primaryBtn}>{busy === 'connect' ? '연결 중…' : 'Gmail 연결'}</button>}
          </div>
        </div>
      </div>
    </dialog>
  )
}

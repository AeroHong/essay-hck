import React, { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase.js'

/**
 * 다른 계정으로 바꾸기: (있으면) 쓰던 내용을 먼저 저장하고 로그아웃한 뒤, 지금 화면으로 돌아오도록
 * 로그인 화면에 보낸다. 로그인 창은 googleProvider의 prompt: 'select_account' 덕분에 매번
 * 계정 선택 화면부터 뜬다(firebase.js). 로그인 팝업은 사용자 클릭 직후에만 열 수 있어서
 * 여기서 바로 signInWithPopup을 부르지 않고, 로그인 화면에서 한 번 더 누르게 한다.
 * @param {() => Promise<any>} [beforeSwitch] 로그아웃 전에 할 일(자동저장 flush 등) — 4초까지만 기다린다
 */
export function useSwitchAccount(beforeSwitch) {
  const navigate = useNavigate()
  const location = useLocation()
  const [switching, setSwitching] = useState(false)

  async function switchAccount() {
    if (switching) return
    setSwitching(true)
    try {
      if (beforeSwitch) {
        await Promise.race([beforeSwitch(), new Promise(r => setTimeout(r, 4000))])
      }
    } catch (err) {
      // 저장이 실패해도 계정은 바꾼다 — 영속 캐시에 남은 쓰기는 이 계정으로 다시 들어오면 재전송된다
      console.error('계정 전환 전 저장 실패:', err)
    }
    try {
      await signOut(auth)
      navigate('/login', { replace: true, state: { from: { pathname: location.pathname }, switching: true } })
    } catch (err) {
      console.error('로그아웃 실패:', err)
      setSwitching(false)
    }
  }

  return { switchAccount, switching }
}

/** 학교 계정인지 판단 — 배정을 만든 교사의 도메인(assignment.teacherDomain)과 비교. 모르면 null. */
export function accountKind(email, teacherDomain) {
  if (!teacherDomain || !email?.includes('@')) return null
  return email.split('@')[1].toLowerCase() === teacherDomain.toLowerCase() ? 'school' : 'personal'
}

/**
 * 지금 로그인한 계정을 보여주고 다른 계정으로 바꿀 수 있는 작은 칩 + 펼침 상자.
 * 학생이 개인 계정과 학교 계정을 오가며 같은 과제를 두 번 작성하는 일을 줄이려고 둔다.
 * @param {import('firebase/auth').User} user
 * @param {string} [teacherDomain] 있으면 학교/개인 계정 구분을 함께 보여준다
 * @param {() => Promise<any>} [beforeSwitch] 로그아웃 전에 저장할 것
 * @param {string} [warning] 바꾸기 전에 알려줄 말(예: 쓴 내용은 이 계정에 남는다)
 * @param {'left'|'right'} [align] 펼침 상자를 칩의 어느 쪽에 맞출지
 */
export default function AccountSwitcher({ user, teacherDomain, beforeSwitch, warning, align = 'left' }) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const { switchAccount, switching } = useSwitchAccount(beforeSwitch)

  useEffect(() => {
    if (!open) return
    function handleDown(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false)
    }
    function handleKey(e) { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', handleDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('pointerdown', handleDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  if (!user) return null
  const email = user.email || '(이메일 없음)'
  const kind = accountKind(user.email, teacherDomain)

  return (
    <div ref={boxRef} className="relative inline-block max-w-full align-middle">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="로그인한 계정 — 눌러서 다른 계정으로 바꾸기"
        className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
          kind === 'personal'
            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
        }`}
      >
        <span aria-hidden="true">👤</span>
        <span className="truncate">{email}</span>
        {kind === 'personal' && <span className="shrink-0 font-semibold">· 개인 계정</span>}
        <span aria-hidden="true" className="shrink-0 text-[10px] opacity-60">▾</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="로그인한 계정"
          className={`absolute top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xl ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">지금 로그인한 계정</p>
          <div className="mt-1.5 flex items-center gap-2.5">
            {user.photoURL
              ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full" />
              : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-lg">👤</span>}
            <div className="min-w-0">
              {user.displayName && <p className="truncate text-sm font-bold text-slate-900">{user.displayName}</p>}
              <p className="break-all text-xs text-slate-600">{email}</p>
            </div>
          </div>

          {kind === 'school' && (
            <p className="mt-3 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800">✅ 학교 계정으로 로그인했어요.</p>
          )}
          {kind === 'personal' && (
            <p className="mt-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-900">
              ⚠️ 개인 계정이에요. 가능하면 <b>학교 계정(@{teacherDomain})</b>으로 로그인해 주세요.
            </p>
          )}
          {warning && <p className="mt-3 text-xs leading-relaxed text-slate-500">{warning}</p>}

          <button
            type="button"
            onClick={switchAccount}
            disabled={switching}
            className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {switching ? '저장하고 로그아웃하는 중…' : '🔄 다른 계정으로 로그인'}
          </button>
        </div>
      )}
    </div>
  )
}

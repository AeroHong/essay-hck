// 교사 본인 Gmail로 메일 보내기 — 서버 없이 브라우저에서 Gmail API를 바로 부른다.
// Classroom 연결(services/classroom.js)과 구글 로그인 설정(CLIENT_ID)은 같지만 권한은 따로 받는다.
// 메일을 보내지 않는 교사에게 메일 권한을 묻지 않기 위해서다.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'
// 어느 계정에서 나가는지 교사에게 보여 주려면 주소 조회 권한이 필요하다
const SCOPES = `${SEND_SCOPE} https://www.googleapis.com/auth/userinfo.email`

let session = null // { token, expiresAt, email }

/** 지금 연결된 보내는 계정. 없거나 곧 끊기면 빈 문자열 */
export const gmailSender = () => (session && Date.now() < session.expiresAt - 60000 ? session.email : '')

/**
 * 메일 권한을 받는다. 팝업이 뜨므로 버튼을 누른 순간에 바로 불러야 한다.
 * @param {string} hint 로그인한 교사의 이메일
 * @returns {Promise<string>} 보내는 계정의 이메일
 */
export async function connectGmail(hint) {
  const oauth2 = window.google?.accounts?.oauth2
  if (!CLIENT_ID || !oauth2) throw new Error('구글 연결을 준비하지 못했습니다. 화면을 새로고침해 주세요.')
  const resp = await new Promise((resolve, reject) => {
    oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      login_hint: hint,
      include_granted_scopes: false,
      callback: r => {
        if (r.error) reject(new Error(r.error === 'access_denied' ? '메일 보내기 권한이 허용되지 않았습니다.' : r.error_description || r.error))
        else resolve(r)
      },
      error_callback: e => reject(new Error(e.type === 'popup_failed_to_open' ? '팝업이 막혔습니다. 이 사이트의 팝업을 허용해 주세요.' : '구글 연결 창이 닫혔습니다.'))
    }).requestAccessToken()
  })
  if (!oauth2.hasGrantedAllScopes(resp, SEND_SCOPE)) throw new Error('권한 창에서 "이메일 보내기"에 체크해 주세요.')
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${resp.access_token}` } })
  const email = res.ok ? (await res.json()).email : ''
  if (!email) throw new Error('보내는 계정을 확인하지 못했습니다. 다시 연결해 주세요.')
  session = { token: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in || 3600) * 1000, email }
  return email
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * 메일 한 통. 한꺼번에 많이 보내 밀린 경우만 두 번 더 해 보고, 보내졌는지 알 수 없는 경우(응답 없음·서버 오류)는
 * 같은 메일이 두 번 가지 않게 다시 보내지 않는다. 오류의 stop이 true면 나머지도 실패할 것이므로 부르는 쪽에서 멈춘다.
 * @param {string} raw utils/resultMail.js buildRawMail의 결과
 */
export async function sendGmail(raw) {
  for (let attempt = 0; ; attempt += 1) {
    if (!gmailSender()) throw Object.assign(new Error('구글 연결이 끊겼습니다. 다시 연결해 주세요.'), { stop: true })
    let res
    try {
      res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw })
      })
    } catch {
      throw Object.assign(new Error('인터넷 연결이 끊겨 보내졌는지 알 수 없습니다. 보낸편지함을 확인해 주세요.'), { stop: true })
    }
    if (res.ok) return
    const error = (await res.json().catch(() => null))?.error
    const busy = res.status === 429 || /^(userRateLimitExceeded|rateLimitExceeded)$/.test(error?.errors?.[0]?.reason || '')
    if (busy && attempt < 2) {
      await wait(1500 * (attempt + 1))
      continue
    }
    if (res.status === 401) session = null
    const message = res.status === 401 ? '구글 연결이 끊겼습니다. 다시 연결해 주세요.'
      : res.status >= 500 ? '구글 서버 오류로 보내졌는지 알 수 없습니다. 보낸편지함을 확인해 주세요.'
        : `보내지 못했습니다. (${error?.message || res.status})`
    throw Object.assign(new Error(message), { stop: busy || res.status === 401 || res.status === 403 })
  }
}

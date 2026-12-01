// 에뮬레이터 시험 데이터 준비 — `node scripts/emu-seed.mjs`
// 1) 에뮬레이터 로그인 창에서 이메일이 teacher로 시작하는 계정(예: teacher@test.com)으로 한 번 로그인한 뒤 실행하면
//    그 계정을 교사로 올리고, 공동 데이터 수집이 켜진 예시 양식·배정(단진자)을 그 교사 것으로 만든다.
// 2) 학생은 로그인 창에서 표시 이름을 "10101 김가온"처럼 학번+이름으로 넣으면 된다.
// 가짜 프로젝트(demo-essay) 에뮬레이터에만 쓴다 — 실제 Firebase에는 닿지 않는다.
import { DESIGN_PRESETS } from '../src/utils/dataCollection.js'

const PROJECT = 'demo-essay'
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}`
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } }
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } }
}
async function setDocument(path, data, mergeFields) {
  const mask = mergeFields ? '?' + mergeFields.map(f => `updateMask.fieldPaths=${f}`).join('&') : ''
  const res = await fetch(`${FS}/${path}${mask}`, {
    method: 'PATCH', headers: owner,
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) })
  })
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
}

const res = await fetch(`${AUTH}/accounts:query`, { method: 'POST', headers: owner, body: JSON.stringify({ returnUserInfo: true }) })
if (!res.ok) throw new Error(`에뮬레이터에 연결하지 못했습니다(먼저 npm run emulators): ${res.status}`)
const users = (await res.json()).userInfo || []
const teachers = users.filter(u => (u.email || '').startsWith('teacher'))
if (!teachers.length) {
  console.log('교사 계정이 없습니다. 앱에서 teacher@test.com 같은 이메일로 먼저 로그인한 뒤 다시 실행하세요.')
  console.log('지금 계정:', users.map(u => `${u.email} (${u.displayName || ''})`).join(', ') || '없음')
  process.exit(1)
}
for (const t of teachers) {
  await setDocument(`users/${t.localId}`, { role: 'teacher' }, ['role'])
  console.log(`교사로 올림: ${t.email}`)
}
const teacherUid = teachers[0].localId
await setDocument('reportTemplates/demo-pendulum', {
  title: '단진자 탐구 보고서(예시)', kind: 'report', active: true, createdBy: teacherUid,
  description: 'Ⅰ. 실험 개요\n· 실험 목적: 단진자의 길이·질량·초기각에 따른 주기를 측정한다.\n· 실험 방법: 10주기 시간을 재서 입력한다.',
  sections: [
    { id: 'd1', type: 'dataset', groupLabel: 'Ⅱ. 실험 결과', heading: '', guidance: '', required: false, wordLimitGuide: null, maxScore: null },
    { id: 'd2', type: 'text', groupLabel: 'Ⅲ. 분석', heading: '길이와 주기', guidance: '10° 자료로 T²–L 그래프를 그려 붙이고, 기울기로 g를 구한다.', required: true, wordLimitGuide: null, maxScore: null },
    { id: 'd3', type: 'text', groupLabel: 'Ⅲ. 분석', heading: '질량·초기각과 주기', guidance: '같은 길이에서 질량·초기각에 따라 주기가 달라졌는지 반복값의 흩어짐과 함께 해석한다.', required: true, wordLimitGuide: null, maxScore: null },
    { id: 'd4', type: 'text', groupLabel: 'Ⅳ. 결론', heading: '', guidance: '탐구 질문에 대한 결론과 오차 원인·개선점을 쓴다.', required: true, wordLimitGuide: null, maxScore: null }
  ]
})
await setDocument('essayAssignments/demo-pendulum', {
  title: '단진자 공동 실험(예시)', responseType: 'structured', templateId: 'demo-pendulum', passageId: null,
  createdBy: teacherUid, status: 'open', teacherDomain: (teachers[0].email || '').split('@')[1] || '',
  calculatorEnabled: false, waitingRoomEnabled: false, examStartedAt: null, timeLimitMinutes: null, focusGuardEnabled: false,
  experiment: null, wordLimit: null, dueAt: null, classroom: null,
  dataCollection: { design: DESIGN_PRESETS.pendulum.design }
})
console.log('예시 배정을 만들었습니다:')
console.log('  교사 대시보드  http://localhost:5199/admin/assignments/demo-pendulum')
console.log('  학생 작성 화면 http://localhost:5199/write/demo-pendulum')

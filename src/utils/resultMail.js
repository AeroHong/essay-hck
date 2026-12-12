// 채점 결과 메일의 내용 — 누구에게 보낼 수 있는지, 본문(HTML·글자), Gmail API에 넘길 원문(MIME).
// 메일 프로그램은 <style>·flex·SVG를 지원하지 않는 곳이 많아 표와 인라인 스타일만 쓰고,
// 빨간 색연필 표시는 PNG로 바꿔 메일 안에 담는다(cid). 스마트 교무실의 메일 틀을 참고했다.
import { finalTotal, gradableSections, gradeReasons, isBlankAnswer, totalOfScores } from './grading.js'
import { markKind, MARK_LABEL } from './redMark.js'

/** 메일에 점수가 나오는 문항 — 배점이 있는 문항 */
const mailSections = template => gradableSections(template).filter(s => Number(s.maxScore) > 0)

// 주소는 메일 머리글에 그대로 들어가므로 줄바꿈·쉼표·꺾쇠가 섞인 값은 받지 않는다
export const isMailAddress = value => /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/.test(value || '')

/**
 * 미참여 학생을 메일 목록에서 제출물처럼 다루기 위한 값. 답안이 없어 결과 페이지 링크는 없고 총점만 보낸다.
 * @param {string} email 명단 이메일
 * @param {number|undefined} score 교사가 준 점수
 * @param {number} [count] 보낸 횟수
 */
export const absentRecipient = (email, name, score, count = 0) => ({ id: `absent:${email}`, absent: true, studentEmail: email, studentName: name, score, resultMail: { count } })

/** 이 학생에게 결과 메일을 보낼 수 없는 까닭. 보낼 수 있으면 빈 문자열 */
export function mailBlockReason(template, submission) {
  if (submission.absent) {
    if (submission.score == null) return '미참여 · 점수 없음'
    return isMailAddress(submission.studentEmail) ? '' : '이메일 없음'
  }
  if (submission.status !== 'submitted') return '미제출'
  const sections = mailSections(template)
  if (!sections.length) return '배점이 있는 문항 없음'
  const left = sections.filter(s => submission.sections?.[s.id]?.score == null).length
  if (left) return `채점 안 된 문항 ${left}개`
  return isMailAddress(submission.studentEmail) ? '' : '이메일 없음'
}

/** 학생 한 명의 결과. withReasons면 학생 화면과 같은 채점 이유를 붙인다. 기본점수가 있으면 총점에 반영한다. */
export function resultOf(template, rubrics, submission, withReasons, assignment) {
  if (submission.absent) return { rows: [], total: submission.score, baseNote: '응시하지 않아 부여된 점수', totalMax: totalOfScores(mailSections(template).map(s => Number(s.maxScore))) }
  const reasons = withReasons ? gradeReasons(template, rubrics, submission) : {}
  const rows = mailSections(template).map(sec => {
    const answer = submission.sections?.[sec.id]
    const max = Number(sec.maxScore)
    return {
      id: sec.id,
      label: sec.heading || sec.groupLabel || '문항',
      score: answer.score,
      max,
      kind: markKind(answer.score, max),
      blank: isBlankAnswer(sec, answer),
      reason: reasons[sec.id] || null
    }
  })
  const { total, raw, raised } = finalTotal(assignment, template, submission, totalOfScores(rows.map(r => r.score)))
  return { rows, total, baseNote: raised ? `문항 점수 합 ${raw}점, 기본점수 ${total}점 적용` : '', totalMax: totalOfScores(rows.map(r => r.max)) }
}

export const markCid = row => `mark-${row.kind}-${row.id}@essay`

const escapeHtml = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function reasonLines({ mode, items, extra }) {
  const lines = items.map(it => mode === 'deductions'
    ? { text: it.text, points: `−${it.points}점`, on: true }
    : { text: `${it.on ? '✓' : '✗'} ${it.text}`, points: it.on ? `${mode === 'criteria' ? '+' : ''}${it.points}점` : '0점', on: it.on })
  return extra > 0 ? [...lines, { text: '그 밖의 감점', points: `−${extra}점`, on: true }] : lines
}

const TABLE = 'table role="presentation" width="100%" cellpadding="0" cellspacing="0"'

function rowHtml(row) {
  const color = line => (line.on ? '' : 'color:#94a3b8;')
  let detail = ''
  if (row.reason) {
    const lines = reasonLines(row.reason).map(l => `<tr><td style="padding:2px 0;${color(l)}">${escapeHtml(l.text)}</td><td align="right" style="padding:2px 0 2px 12px;white-space:nowrap;${color(l)}">${l.points}</td></tr>`)
    detail = `<${TABLE} style="margin-top:6px;font-size:13px;color:#475569;">${lines.join('')}</table>`
  } else if (row.blank) {
    detail = '<div style="margin-top:4px;font-size:13px;color:#64748b;">답을 쓰지 않았습니다.</div>'
  }
  return `<tr>
<td width="52" valign="top" style="padding:10px 0;border-top:1px solid #e2e8f0;"><img src="cid:${escapeHtml(markCid(row))}" width="44" height="44" alt="${MARK_LABEL[row.kind]}" style="display:block;color:#dc2626;font-size:12px;"></td>
<td valign="top" style="padding:18px 0 12px 10px;border-top:1px solid #e2e8f0;">
<${TABLE}><tr><td style="font-size:15px;font-weight:700;color:#1e293b;">${escapeHtml(row.label)}</td><td align="right" style="padding-left:12px;white-space:nowrap;font-size:15px;color:#1e293b;"><strong>${row.score}</strong> / ${row.max}점</td></tr></table>
${detail}</td></tr>`
}

/**
 * @param {{title:string, name:string, result:object|null, note:string, link:string}} p result가 없으면 확인 링크만, link가 없으면(미참여) 점수만 담는다
 * @returns {{subject:string, html:string, text:string}}
 */
export function buildResultMail({ title, name, result, note, link }) {
  const memo = (note || '').trim()
  const greeting = result ? '채점 결과를 안내합니다.' : '채점 결과가 나왔습니다. 아래에서 확인하세요.'
  const footer = (link ? '답안을 작성한 계정으로 로그인해야 볼 수 있습니다. ' : '') + '궁금한 점은 담당 선생님께 문의하세요.'
  const html = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f1f5f9;">
<${TABLE} style="background:#f1f5f9;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;line-height:1.6;">
<tr><td style="background:#2f4a66;border-radius:10px 10px 0 0;padding:20px 28px;color:#ffffff;font-size:18px;font-weight:700;">${escapeHtml(title)}</td></tr>
<tr><td style="padding:24px 28px;font-size:15px;color:#1f2937;">
<p style="margin:0 0 18px;"><strong>${escapeHtml(name)}</strong> 학생, ${greeting}</p>
${result ? `<${TABLE} style="background:#f8fafc;border-radius:8px;margin-bottom:18px;"><tr><td style="padding:14px 18px;font-size:14px;color:#475569;">총점${result.baseNote ? `<div style="font-size:12px;color:#64748b;">${result.baseNote}</div>` : ''}</td><td align="right" style="padding:14px 18px;font-size:15px;color:#475569;"><strong style="font-size:26px;color:#dc2626;">${result.total}</strong> / ${result.totalMax}점</td></tr></table>` : ''}
${memo ? `<div style="background:#fffbeb;border-radius:8px;padding:12px 18px;margin-bottom:18px;font-size:14px;color:#374151;">${escapeHtml(memo).replace(/\r?\n/g, '<br>')}</div>` : ''}
${result ? `<${TABLE}>${result.rows.map(rowHtml).join('')}</table>` : ''}
${link ? `<p style="margin:22px 0 6px;text-align:center;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#2f4a66;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 22px;border-radius:8px;">내 답안에서 확인하기</a></p>` : ''}
</td></tr>
<tr><td style="padding:14px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">${footer}</td></tr>
</table></td></tr></table></body></html>`

  const rowText = r => {
    const lines = r.reason ? reasonLines(r.reason).map(l => `${l.text} ${l.points}`) : r.blank ? ['답을 쓰지 않았습니다.'] : []
    return [`[${MARK_LABEL[r.kind]}] ${r.label}: ${r.score} / ${r.max}점`, ...lines.map(l => `  - ${l}`)]
  }
  const text = [
    title, '', `${name} 학생, ${greeting}`,
    ...(result ? ['', `총점 ${result.total} / ${result.totalMax}점${result.baseNote ? ` (${result.baseNote})` : ''}`] : []),
    ...(memo ? ['', memo] : []),
    ...(result?.rows.length ? ['', ...result.rows.flatMap(rowText)] : []),
    ...(link ? ['', `내 답안에서 확인하기: ${link}`] : []),
    '', footer
  ].join('\n')
  return { subject: `[채점 결과] ${title}`, html, text }
}

function base64(text) {
  let bin = ''
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b)
  return btoa(bin)
}
const wrap = b64 => b64.replace(/.{76}(?=.)/g, '$&\r\n')

/** 한글 제목. 한 조각이 75자를 넘으면 안 되므로 글자 단위로 나눠 여러 줄에 쓴다(RFC 2047). */
function encodeHeader(text) {
  const chars = [...text.replace(/\s+/g, ' ')]
  const parts = []
  for (let i = 0; i < chars.length; i += 10) parts.push(`=?UTF-8?B?${base64(chars.slice(i, i + 10).join(''))}?=`)
  return parts.join('\r\n ')
}

/**
 * Gmail API messages.send에 넘길 raw(base64url). 보낸 사람은 Gmail이 로그인한 계정으로 채운다.
 * @param {{to:string, subject:string, html:string, text:string, images:Array<{cid:string, data:string}>}} mail data는 PNG의 base64
 */
export function buildRawMail({ to, subject, html, text, images }) {
  if (!isMailAddress(to)) throw new Error('이메일 주소가 올바르지 않습니다.')
  const id = crypto.randomUUID().replace(/-/g, '')
  const part = (type, body, extra = []) => [`Content-Type: ${type}`, 'Content-Transfer-Encoding: base64', ...extra, '', wrap(body)].join('\r\n')
  const lines = [
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; type="multipart/alternative"; boundary="rel${id}"`,
    '',
    `--rel${id}`,
    `Content-Type: multipart/alternative; boundary="alt${id}"`,
    '',
    `--alt${id}`,
    part('text/plain; charset="UTF-8"', base64(text)),
    `--alt${id}`,
    part('text/html; charset="UTF-8"', base64(html)),
    `--alt${id}--`,
    ...images.flatMap((img, i) => [
      `--rel${id}`,
      part('image/png', img.data, [`Content-ID: <${img.cid}>`, `Content-Disposition: inline; filename="mark${i + 1}.png"`])
    ]),
    `--rel${id}--`
  ]
  return base64(lines.join('\r\n')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

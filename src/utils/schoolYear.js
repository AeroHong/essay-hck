// 학년도·학기 — 3월에 새 학년도가 시작한다(1~2월은 앞 학년도의 2학기).

/** @param {Date} [date] */
export function schoolYearOf(date = new Date()) {
  return date.getMonth() < 2 ? date.getFullYear() - 1 : date.getFullYear()
}

/** 3~8월 1학기, 9~2월 2학기 */
export function termOf(date = new Date()) {
  const m = date.getMonth() + 1
  return m >= 3 && m <= 8 ? '1학기' : '2학기'
}

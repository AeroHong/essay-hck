import React from 'react'

/**
 * 모둠 편성표 인쇄물 — 어떤 활동이든 {label, teams, none}만 있으면 찍을 수 있게 공동 데이터와 분리해 둔다.
 *  - kind 'overview': 반마다 한 장, 모든 모둠을 한눈에(칠판·게시용)
 *  - kind 'cards'   : 모둠마다 명단 한 장(책상 위·모둠 배부용), 한 장에 1·2·4모둠
 *
 * @param {{
 *   groups: Array<{label: string, teams: Array<Array<{key,no,name}>>, none: Array<{key,no,name}>}>,
 *   kind: 'overview'|'cards', title: string, perPage?: 1|2|4,
 *   showNone?: boolean, roleColumn?: boolean, signColumn?: boolean, landscape?: boolean
 * }} props
 */
export default function GroupPrintSheets({ groups, kind, title, perPage = 2, showNone = true, roleColumn = false, signColumn = false, landscape = true }) {
  if (kind === 'overview') {
    return groups.map((g, i) => <OverviewSheet key={i} group={g} title={title} showNone={showNone} landscape={landscape} />)
  }
  const cards = groups.flatMap(g => g.teams.map((list, t) => ({ label: g.label, team: t + 1, list })).filter(c => c.list.length))
  const pages = []
  for (let i = 0; i < cards.length; i += perPage) pages.push(cards.slice(i, i + perPage))
  return pages.map((page, i) => (
    <div key={i} className={`gp-sheet gp-cards gp-per-${perPage}`}>
      {page.map(c => <TeamCard key={`${c.label}-${c.team}`} card={c} title={title} perPage={perPage} roleColumn={roleColumn} signColumn={signColumn} />)}
    </div>
  ))
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`
}

function OverviewSheet({ group, title, showNone, landscape }) {
  const n = group.teams.length
  const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 || !landscape ? 3 : n <= 8 ? 4 : 5
  const total = group.teams.reduce((s, t) => s + t.length, 0)
  return (
    <div className={`gp-sheet gp-overview ${landscape ? 'gp-landscape' : ''}`}>
      <div className="mb-4 flex items-end justify-between gap-4 border-b-2 border-gray-800 pb-2">
        <div>
          {title && <p className="text-sm text-gray-500">{title}</p>}
          <h1 className="text-2xl font-extrabold text-gray-900">{group.label} 모둠 편성표</h1>
        </div>
        <p className="text-right text-xs text-gray-500">{n}모둠 · {total}명<br />{today()}</p>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {group.teams.map((list, i) => (
          <div key={i} className="gp-avoid rounded-lg border-2 border-gray-700 p-3">
            <p className="mb-2 flex items-baseline justify-between border-b border-gray-300 pb-1">
              <span className="text-xl font-extrabold text-gray-900">{i + 1}모둠</span>
              <span className="text-xs text-gray-500">{list.length}명</span>
            </p>
            {list.length ? (
              <ol className="space-y-1">
                {list.map(m => (
                  <li key={m.key} className="flex items-baseline gap-2 text-lg">
                    <span className="w-14 shrink-0 font-mono text-xs text-gray-500">{m.no}</span>
                    <span className="font-semibold text-gray-900">{m.name}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-xs text-gray-400">(비어 있음)</p>}
          </div>
        ))}
      </div>
      {showNone && group.none.length > 0 && (
        <p className="gp-avoid mt-4 rounded-lg border border-dashed border-gray-400 px-3 py-2 text-sm text-gray-700">
          <b>모둠 미정 {group.none.length}명</b> — {group.none.map(m => [m.no, m.name].filter(Boolean).join(' ')).join(', ')}
        </p>
      )}
    </div>
  )
}

const CARD_SIZES = {
  1: { head: 'text-5xl', sub: 'text-base', row: 'text-2xl', pad: 'py-3' },
  2: { head: 'text-3xl', sub: 'text-sm', row: 'text-lg', pad: 'py-2' },
  4: { head: 'text-xl', sub: 'text-xs', row: 'text-sm', pad: 'py-1' }
}

function TeamCard({ card, title, perPage, roleColumn, signColumn }) {
  const sz = CARD_SIZES[perPage] || CARD_SIZES[2]
  return (
    <div className="gp-card flex flex-col overflow-hidden">
      <div className="mb-3 flex items-end justify-between gap-3 border-b-2 border-gray-800 pb-2">
        <div className="min-w-0">
          {title && <p className={`${sz.sub} truncate text-gray-500`}>{title}</p>}
          <p className={`${sz.head} font-extrabold text-gray-900`}>{card.label} · {card.team}모둠</p>
        </div>
        <p className={`${sz.sub} shrink-0 text-gray-500`}>{card.list.length}명</p>
      </div>
      <table className={`w-full border-collapse ${sz.row}`}>
        <thead>
          <tr className="text-left text-[0.7em] text-gray-500">
            <th className="w-[10%] border-b border-gray-400 pb-1 font-medium">번호</th>
            <th className="w-[22%] border-b border-gray-400 pb-1 font-medium">학번</th>
            <th className="border-b border-gray-400 pb-1 font-medium">이름</th>
            {roleColumn && <th className="w-[26%] border-b border-gray-400 pb-1 font-medium">역할</th>}
            {signColumn && <th className="w-[18%] border-b border-gray-400 pb-1 font-medium">확인</th>}
          </tr>
        </thead>
        <tbody>
          {card.list.map((m, i) => (
            <tr key={m.key} className="border-b border-gray-200">
              <td className={`${sz.pad} text-gray-500`}>{i + 1}</td>
              <td className={`${sz.pad} font-mono text-[0.85em] text-gray-600`}>{m.no}</td>
              <td className={`${sz.pad} font-bold text-gray-900`}>{m.name}</td>
              {roleColumn && <td className={sz.pad} />}
              {signColumn && <td className={sz.pad} />}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** 인쇄용 CSS — 화면에서는 A4 미리보기처럼, 인쇄할 때는 한 장씩 끊어 찍는다. */
export const GROUP_PRINT_CSS = `
  @page { size: A4; margin: 12mm; }
  @page gp-land { size: A4 landscape; margin: 12mm; }
  .gp-sheet { background: #fff; box-sizing: border-box; margin: 0 auto 24px; padding: 12mm; width: 210mm; box-shadow: 0 1px 4px rgba(0,0,0,.12); }
  .gp-sheet.gp-landscape { width: 297mm; }
  .gp-cards { height: 297mm; display: grid; gap: 0; }
  .gp-per-1 { grid-template-rows: 1fr; }
  .gp-per-2 { grid-template-rows: 1fr 1fr; }
  .gp-per-4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }
  .gp-card { padding: 6mm; min-height: 0; }
  .gp-per-2 .gp-card + .gp-card { border-top: 1px dashed #9ca3af; }
  .gp-per-4 .gp-card:nth-child(even) { border-left: 1px dashed #9ca3af; }
  .gp-per-4 .gp-card:nth-child(n+3) { border-top: 1px dashed #9ca3af; }
  @media print {
    html, body { background: #fff !important; }
    .gp-sheet { margin: 0; padding: 0; width: auto; box-shadow: none; break-after: page; page-break-after: always; }
    .gp-sheet:last-child { break-after: auto; page-break-after: auto; }
    .gp-sheet.gp-landscape { width: auto; page: gp-land; }
    .gp-cards { height: 272mm; }
    .gp-avoid { break-inside: avoid; page-break-inside: avoid; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`

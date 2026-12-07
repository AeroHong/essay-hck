import React from 'react'

/**
 * 소리 측정기(sound-lab) 결과 — 진동수-세기 그래프 이미지와 학생이 고른 공명 진동수 후보.
 * 학생 작성 화면·보고서 섹션·대시보드·리플레이·인쇄가 ExperimentReport를 거쳐 같은 모양으로 본다.
 * 진동수 간격·음속 같은 해석은 학생이 보고서에 직접 쓰도록 여기서는 계산해 보여 주지 않는다.
 * @param {{result: object, compact?: boolean}} props
 */
export default function SoundReport({ result, compact = false }) {
  const peaks = [...(result.peaks || [])].sort((a, b) => a.f - b.f)
  const runs = result.runs || []
  const updated = result.updatedAt?.toDate?.()

  return (
    <div className="space-y-3">
      {result.setId && (
        <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
          🧑‍🤝‍🧑 {result.setLabel ? `${result.setLabel} · ` : ''}{result.team}모둠 결과{result.submittedByName ? ` — ${result.submittedByName} 제출` : ''}
        </p>
      )}
      {result.pngUrl && (
        <a href={result.pngUrl} target="_blank" rel="noopener noreferrer" className="block">
          <img src={result.pngUrl} alt="진동수-세기 그래프" className="w-full rounded-lg border border-gray-200 bg-[#0a0e15]" loading="lazy" />
        </a>
      )}
      {runs.length > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
          <span className="font-semibold text-gray-600">기록</span>
          {runs.map((r, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <i className="inline-block h-2 w-2 rounded-full" style={{ background: r.color || '#4a9eff' }} />
              {r.name} <span className="text-gray-400">({(r.points || []).length}점)</span>
            </span>
          ))}
        </p>
      )}
      <div className="overflow-hidden rounded-lg border border-gray-200">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>
              <th className="px-3 py-1.5 text-left font-medium">#</th>
              <th className="px-3 py-1.5 text-left font-medium">공명 진동수 후보 (Hz)</th>
              <th className="px-3 py-1.5 text-left font-medium">모드 n</th>
              <th className="px-3 py-1.5 text-left font-medium">세기 (dBFS)</th>
              {runs.length > 1 && <th className="px-3 py-1.5 text-left font-medium">기록</th>}
            </tr>
          </thead>
          <tbody>
            {peaks.length ? peaks.map((p, i) => (
              <tr key={i} className="border-t border-gray-100">
                <td className="px-3 py-1.5 text-gray-400">{i + 1}</td>
                <td className="px-3 py-1.5 font-semibold text-gray-900">{Number(p.f).toFixed(1)}</td>
                <td className="px-3 py-1.5">{p.n ?? <span className="text-gray-300">—</span>}</td>
                <td className="px-3 py-1.5 text-gray-600">{Number(p.db).toFixed(1)}</td>
                {runs.length > 1 && <td className="px-3 py-1.5 text-gray-600">{p.run}</td>}
              </tr>
            )) : (
              <tr><td colSpan={5} className="px-3 py-3 text-center text-xs text-gray-400">고른 공명 진동수 후보가 없어요.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {!compact && (
        <p className="text-xs text-gray-400">
          {[
            updated && `${updated.toLocaleString('ko-KR')} 제출`,
            result.attemptCount > 1 && `${result.attemptCount}회째`,
            '세기는 측정 기기 마이크 기준 상대값'
          ].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  )
}

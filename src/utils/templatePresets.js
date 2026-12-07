// 보고서 양식 예시 — 양식 편집 화면의 '예시에서 시작'과 배정 화면에서 불러온다.
// 실험마다 바뀌는 내용(실험 이름·변수·방법)은 넣지 않는다: 양식 설명(Ⅰ. 실험 개요)은 비워 두고,
// 배정 화면의 '설계에서 실험 개요 채우기'로 그 배정의 공동 데이터 설계에서 채운다.

const text = (id, groupLabel, heading, guidance, extra = {}) => ({
  id, type: 'text', groupLabel, heading, guidance, required: true, wordLimitGuide: null, maxScore: null, ...extra
})

const table = (id, groupLabel, heading, guidance, spec, extra = {}) => ({
  id, type: 'table', groupLabel, heading, guidance, table: spec, required: true, wordLimitGuide: null, maxScore: null, ...extra
})

export const REPORT_TEMPLATE_PRESETS = {
  standingWave: {
    label: '정상파 문제해결 보고서 (소리의 속력)',
    hint: '파이프와 소리 발생기·측정기로 음속을 구하는 문제해결 실험 — 설계·측정표·분석표·이론값 비교·고찰',
    template: {
      title: '파이프를 이용해 소리의 속력을 측정하라!',
      description: '주어진 파이프와 스마트기기의 소리 발생 및 측정 기능을 활용하여 공기 중 소리의 속력을 구하시오.\n실험 방법은 모둠별로 설계하며, 측정 결과를 바탕으로 소리의 속력을 구한 과정과 결과의 타당성을 설명하시오.',
      sections: [
        text('sw_tools', 'Ⅰ. 실험 설계', '실험 도구의 활용', '주어진 실험 도구(파이프, 소리 발생기, 소리 측정기 등)를 어떻게 활용할 것인지 쓴다.'),
        text('sw_quantity', 'Ⅰ. 실험 설계', '측정할 물리량', '소리의 속력을 구하기 위해 어떤 물리량을 측정해야 하는지 쓴다.'),
        text('sw_plan', 'Ⅰ. 실험 설계', '소리의 속력을 구하는 방법', '측정한 물리량으로 소리의 속력을 어떻게 구할 수 있는지, 정상파에 대해 배운 내용을 활용해 쓴다.'),
        table('sw_conditions', 'Ⅱ. 실험 수행 및 데이터 수집', '실험 조건', '파이프 길이와 실험실 온도를 측정해 적는다. 기기 배치·음량 등 기타 조건도 적는다.',
          { corner: '측정 항목', columns: ['측정값'], rows: ['파이프의 길이 (m)', '실험실 온도 (℃)', '기타 실험 조건'] }),
        { id: 'sw_graph', type: 'experiment', groupLabel: 'Ⅱ. 실험 수행 및 데이터 수집', heading: '진동수에 따른 소리 크기 측정 그래프', guidance: '', required: false, wordLimitGuide: null, maxScore: null },
        table('sw_analysis', 'Ⅲ. 실험 결과 분석', '정상파 모드별 분석', '측정한 공명 진동수를 정상파 형성 조건과 연결해 파장과 음속을 구한다. 모든 모드를 측정할 필요는 없으며, 측정하지 못한 모드는 비워 둔다.',
          { corner: '정상파 모드', columns: ['측정 진동수 (Hz)', '파장 (m)', '계산한 음속 (m/s)'], rows: ['기본 진동', '2차', '3차', '4차', '평균'] }),
        text('sw_mode_reason', 'Ⅲ. 실험 결과 분석', '모드를 판단한 근거와 계산 과정', '측정한 공명 진동수가 몇 차 정상파인지 판단한 근거와, 파장·음속을 구한 계산 과정을 쓴다.'),
        table('sw_compare', 'Ⅳ. 실험값과 이론값 비교', '', '공기 중 소리의 속력은 섭씨온도 t에 따라 근사적으로 v = 331.3 + 0.606t (m/s)이다. 실험실 온도로 이론값을 계산하고 실험값과 비교한다.\n상대 오차 = |실험값 − 이론값| ÷ 이론값 × 100 (%)',
          { corner: '항목', columns: ['값'], rows: ['실험실 온도 (℃)', '이론값 (m/s)', '실험값 — 평균 음속 (m/s)', '절대 오차 (m/s)', '상대 오차 (%)'] }),
        text('sw_principle', 'Ⅴ. 탐구 결론 및 고찰', '측정 원리', '이번 실험에서 소리의 속력을 측정할 수 있었던 물리적 원리를 설명한다.'),
        text('sw_diff', 'Ⅴ. 탐구 결론 및 고찰', '실험값과 이론값의 차이', '실험값과 이론값은 얼마나 차이가 났는지 쓴다.'),
        text('sw_modes', 'Ⅴ. 탐구 결론 및 고찰', '모드별 결과의 일치', '여러 정상파 모드에서 구한 소리의 속력은 서로 일치하는지 쓴다.'),
        text('sw_cause', 'Ⅴ. 탐구 결론 및 고찰', '차이의 원인', '실험값과 이론값의 차이가 생긴 원인을 실험 과정에서 구체적으로 추론한다.'),
        text('sw_improve', 'Ⅴ. 탐구 결론 및 고찰', '개선 방안', '더 정확한 결과를 얻기 위해 실험 방법을 어떻게 개선할 수 있는지 쓴다.'),
        { id: 'sw_class', type: 'dataset', groupLabel: 'Ⅵ. 반 전체 데이터', heading: '', guidance: '모둠별 결과를 모은 반 전체 데이터표이다. 수업 마지막에 함께 비교한다.', required: false, wordLimitGuide: null, maxScore: null }
      ]
    }
  },
  dataInquiry: {
    label: '공동 데이터 탐구 보고서',
    hint: '공동 데이터 수집과 함께 쓰는 범용 틀 — 가설·학급 데이터·그래프 해석·AI 활용 기록·결론·평가',
    template: {
      title: '공동 데이터 탐구 보고서',
      description: '',
      sections: [
        text('di_hyp', 'Ⅰ. 탐구 설계', '가설', '탐구 질문에 대한 나의 예상과 그 이유를 쓴다.'),
        { id: 'di_data', type: 'dataset', groupLabel: 'Ⅱ. 실험 결과', heading: '', guidance: '', required: false, wordLimitGuide: null, maxScore: null },
        text('di_graph', 'Ⅲ. 데이터 분석', '그래프와 해석', '분석에 쓴 행·필터(예: 10° 자료만)를 밝히고, 그래프를 붙인 뒤 경향을 해석한다.'),
        text('di_ai', 'Ⅲ. 데이터 분석', 'AI 활용 기록', 'AI에게 한 요청과 받은 결과를 쓰고, 그중 직접 계산하거나 확인한 부분을 밝힌다.'),
        text('di_concl', 'Ⅳ. 결론', '', '탐구 질문에 답하고, 가설이 맞았는지 데이터를 근거로 쓴다.'),
        text('di_eval', 'Ⅴ. 평가', '오차와 개선', '오차가 생긴 원인을 실험 과정에서 구체적으로 찾고, 줄일 방법을 제안한다.')
      ]
    }
  },
  inquiry: {
    label: '기본 탐구 보고서',
    hint: '실험 데이터 없이 쓰는 탐구 보고서 틀 — 주제·가설·방법·결과·결론',
    template: {
      title: '탐구 보고서',
      description: '',
      sections: [
        text('iq_topic', 'Ⅰ. 탐구 주제', '탐구 질문', '내가 알아보고 싶은 것을 질문 한 문장으로 쓴다.'),
        text('iq_hyp', 'Ⅰ. 탐구 주제', '가설', '질문에 대한 예상과 그 이유를 쓴다.'),
        text('iq_method', 'Ⅱ. 탐구 방법', '', '변인(바꾸는 것·재는 것·같게 하는 것)과 절차를 쓴다.'),
        text('iq_result', 'Ⅲ. 결과', '', '얻은 자료를 표나 그래프로 정리한다.'),
        text('iq_concl', 'Ⅳ. 결론 및 평가', '', '결과로 질문에 답하고, 한계와 더 알아보고 싶은 점을 쓴다.')
      ]
    }
  }
}

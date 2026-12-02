// 보고서 양식 예시 — 양식 편집 화면의 '예시에서 시작'과 배정 화면에서 불러온다.
// 실험마다 바뀌는 내용(실험 이름·변수·방법)은 넣지 않는다: 양식 설명(Ⅰ. 실험 개요)은 비워 두고,
// 배정 화면의 '설계에서 실험 개요 채우기'로 그 배정의 공동 데이터 설계에서 채운다.

const text = (id, groupLabel, heading, guidance, extra = {}) => ({
  id, type: 'text', groupLabel, heading, guidance, required: true, wordLimitGuide: null, maxScore: null, ...extra
})

export const REPORT_TEMPLATE_PRESETS = {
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

// 보고서 양식 섹션 중 학생이 글을 쓰지 않고 자동으로 채워지는 종류 —
// 'experiment'(Motion Tracker 실험 결과), 'dataset'(공동 데이터 학급 데이터표).
// 작성 진행도·필수 검사·수정 비교에서는 빼고, 화면마다 자기 방식으로 보여 준다.
export const AUTO_SECTION_TYPES = ['experiment', 'dataset']

export function isAutoSection(sec) {
  return AUTO_SECTION_TYPES.includes(sec?.type)
}

export const DATASET_PRINT_NOTE = '📊 공동 데이터 — 반 전체가 함께 모은 데이터표입니다(배정 대시보드의 공동 데이터 화면에서 보고 내려받을 수 있어요).'

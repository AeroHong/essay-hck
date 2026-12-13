import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../App.jsx'
import TeacherRequestCard from '../../components/TeacherRequestCard.jsx'
import AppHeader from '../../components/brand/AppHeader.jsx'

// 교사용 사용법 페이지(/help). 화면 이미지는 public/help/*.jpg — 실제 교사 계정 화면을
// 촬영해 넣었다. 이미지가 없으면(아직 촬영 전) 그 자리만 조용히 비운다.

function Shot({ src, alt }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <figure className="my-4">
      <img
        src={`/help/${src}`}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full rounded-xl border border-gray-200 shadow-sm"
      />
      <figcaption className="mt-1.5 text-center text-xs text-gray-400">{alt}</figcaption>
    </figure>
  )
}

function Steps({ children }) {
  return <ol className="my-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700">{children}</ol>
}

function Tip({ children, tone = 'indigo' }) {
  const tones = {
    indigo: 'border-indigo-100 bg-indigo-50 text-indigo-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    red: 'border-red-200 bg-red-50 text-red-800'
  }
  return <div className={`my-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${tones[tone]}`}>{children}</div>
}

function B({ children }) {
  return <b className="font-semibold text-gray-900">{children}</b>
}

const SECTIONS = [
  {
    id: 'start',
    title: '1. 시작하기',
    body: (
      <>
        <Steps>
          <li>학교 구글 계정으로 <B>구글 계정으로 로그인</B>합니다.</li>
          <li>처음 로그인하면 아래와 같은 <B>선생님이신가요?</B> 화면이 나옵니다. <B>교사 권한 요청하기</B>를 누르세요.</li>
          <li>관리자가 승인하면 새로고침 없이 교사 홈(배정 목록)으로 바뀝니다. 승인 전에도 이 사용법 페이지는 볼 수 있습니다.</li>
        </Steps>
        <figure className="my-4">
          <div className="mx-auto max-w-md rounded-2xl bg-canvas p-4" aria-hidden="true">
            <TeacherRequestCard preview />
          </div>
          <figcaption className="mt-1.5 text-center text-xs text-gray-400">처음 로그인한 화면 — 교사 권한 요청하기</figcaption>
        </figure>
        <Shot src="home.jpg" alt="교사 홈 — 자료 관리 카드와 배정 목록" />
        <p className="text-sm text-gray-700">
          교사 홈의 카드에서 <B>📝 서술형 문항 관리</B>, <B>📋 보고서 양식 관리</B>, <B>📄 지문 관리</B>로 이동하고,
          <B> + 새 배정 만들기</B>로 학생에게 나눠줄 과제를 만듭니다. 기본 순서는
          <B> 지문·문항 준비 → 배정 만들기 → 링크 공유(또는 Classroom 게시) → 대시보드에서 진행 확인 → 재생·채점</B>입니다.
        </p>
      </>
    )
  },
  {
    id: 'passages',
    title: '2. 지문 관리',
    body: (
      <>
        <p className="text-sm text-gray-700">학생이 읽고 답할 읽기자료입니다. "서술형(지문 + 자유서술)" 배정에는 반드시 필요하고, 다른 유형에서는 선택입니다.</p>
        <Steps>
          <li><B>📄 지문 관리</B> → <B>+ 새 지문</B>을 누릅니다.</li>
          <li><B>제목</B>과 <B>본문</B>을 작성합니다. 이미지는 붙여넣기(Ctrl+V)나 끌어다 놓기로 넣고, <B>/</B>를 치면 서식 메뉴가 뜹니다.</li>
          <li>한글/워드로 만든 자료가 있으면 <B>DOCX 읽기자료 불러오기</B>로 서식·이미지째 가져올 수 있습니다.</li>
          <li>필요하면 <B>영상 URL</B>(유튜브), <B>논술 문항</B>, <B>목표 분량 가이드</B>를 채우고 저장합니다.</li>
        </Steps>
        <Shot src="passage-editor.jpg" alt="지문 작성 화면" />
        <Tip>이미 배정에 쓰인 지문을 고치면 그 배정의 학생 화면에도 반영됩니다. 시험 중에는 수정하지 마세요.</Tip>
      </>
    )
  },
  {
    id: 'templates',
    title: '3. 보고서 양식 관리',
    body: (
      <>
        <p className="text-sm text-gray-700">탐구보고서처럼 학생이 <B>정해진 항목(섹션)을 순서대로 채우는</B> 양식입니다.</p>
        <Steps>
          <li><B>📋 보고서 양식 관리</B> → <B>+ 새 양식</B>.</li>
          <li><B>양식 제목</B>, <B>양식 설명</B>(학생 화면 상단에 표시)을 입력합니다.</li>
          <li><B>+ 섹션 추가</B>로 항목을 만들고 각 섹션의 <B>소제목</B>, <B>안내 문구</B>, <B>분량 가이드</B>를 입력합니다. <B>그룹 라벨</B>이 같은 섹션이 연속되면 화면에서 묶여 보입니다.</li>
          <li>채점하려면 섹션마다 <B>배점</B>을 넣습니다. 배점을 넣은 섹션 아래에 <B>모범답안·채점 기준</B> 칸이 나오고, 채점 화면과 AI 채점 연계에 그대로 쓰입니다(학생에게는 보이지 않음). 배정 화면의 <B>이 배정용으로 고치기</B>에서도 같습니다. <B>📊 공동 데이터</B>·<B>🔬 실험 결과</B> 칸도 배점을 넣으면 채점할 수 있고, 공동 데이터 칸은 채점 화면에 그 학생 모둠의 측정 행과 <B>누가 입력했는지</B>가 나옵니다.</li>
        </Steps>
        <Shot src="template-editor.jpg" alt="보고서 양식 편집 화면" />
      </>
    )
  },
  {
    id: 'question-sets',
    title: '4. 서술형 문항 관리',
    body: (
      <>
        <p className="text-sm text-gray-700">시험 문항처럼 <B>문항마다 그림·수식이 들어간 문제</B>를 만들 때는 보고서 양식보다 이 메뉴가 편합니다.</p>
        <Steps>
          <li><B>📝 서술형 문항 관리</B> → <B>+ 새 문항 세트</B>.</li>
          <li><B>문항 세트 제목</B>과 <B>공통 안내</B>(모든 문항에 공통인 조건·그림·표)를 입력합니다.</li>
          <li><B>+ 문항 추가</B>로 문항을 만들고, <B>문항 내용</B>에 글과 그림(붙여넣기/끌어다 놓기)을 넣습니다.</li>
          <li>문항별 <B>배점</B>과 <B>분량 가이드</B>를 입력합니다.</li>
          <li>단위·자릿수처럼 틀린 만큼 빼는 문항은 채점 방식을 <B>감점 (만점에서 빼기)</B>로 고릅니다. 감점 항목은 0.5점이 기본이고 바꿀 수 있습니다. 채점할 때는 숫자키로 해당하는 감점을 고르고, 목록에 없는 감점은 <B>−</B> 키로 0.5점씩 뺍니다.</li>
          <li><B>모범답안·채점 기준</B>(선택)도 여기서 적습니다. 학생에게는 보이지 않고, 이 문항 세트를 쓰는 모든 배정의 채점 화면과 AI 채점 연계에 쓰입니다. 채점 화면에서 기준을 고치면 <B>그 배정에만</B> 적용됩니다.</li>
          <li><B>저장</B>을 누릅니다.</li>
          <li>공통 자료 아래 1-1, 1-2처럼 나누려면 <B>+ 하위 문항 추가</B>. 빗금 칠하기처럼 <B>그림 자체가 답</B>인 문항은 <B>그림 위 표시</B>에 그림을 올립니다(글 답안 칸은 나오지 않음).</li>
          <li>학생은 모든 문항 내용 위에 펜으로 <B>밑줄·풀이 필기</B>를 할 수 있습니다(손가락으로 밀면 스크롤). 풀이용 그래프는 문항 내용에 그림으로 넣으면 됩니다. 필기는 답으로 치지 않고, 재생 화면에서 참고로 볼 수 있습니다.</li>
          <li>만들어 둔 문항은 목록의 <B>PDF</B>를 눌러 내려받습니다. 공통 안내·배점을 넣을지, 시험지처럼 <B>학번·이름·답안 칸</B>을 넣을지 고른 뒤 <B>PDF로 저장</B>을 누르고, 인쇄 창의 대상에서 'PDF로 저장'을 고르세요.</li>
        </Steps>
        <Shot src="question-set-editor.jpg" alt="서술형 문항 세트 편집 화면" />
      </>
    )
  },
  {
    id: 'assignments',
    title: '5. 배정 만들기',
    body: (
      <>
        <Steps>
          <li>교사 홈에서 <B>+ 새 배정 만들기</B>.</li>
          <li><B>응답 유형</B>을 고릅니다.
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li><B>서술형 (지문 + 자유서술)</B> — 지문 필수, 답안은 한 칸.</li>
              <li><B>서술형 평가-문항 (양식별 답변 + 채점)</B> — 문항 세트/양식의 문항별로 답하고, 교사가 문항별 점수를 매깁니다. <B>공학용 계산기</B>를 켤 수 있습니다.</li>
              <li><B>구조화된 보고서</B> — 양식의 항목별로 작성, 채점 없음.</li>
            </ul>
          </li>
          <li>양식/문항 세트와 지문을 고르고 <B>배정 제목</B>, <B>마감일</B>을 입력합니다.</li>
          <li>모두 같은 시각에 시작하려면 <B>⏳ 평가 시작 전 준비 시간(대기실)</B>을 켭니다. 학생은 문항 없이 연습용 문항(문항 위 필기·그림 위 빗금 연습)·입력창·계산기만 보다가, 대시보드에서 <B>▶ 평가 시작</B>을 누르는 순간 문항을 받습니다. 평가 중에 <B>⏸ 일시정지(대기실로)</B>를 누르면 작성 중인 학생도 문항이 가려진 채 대기실로 가고 남은 시간이 멈춥니다. <B>▶ 평가 재개</B>를 누르면 쓰던 답안으로 돌아오고, 멈춘 시간만큼 종료 시각이 늦춰집니다.</li>
          <li><B>제한시간</B>을 정하면 남은 시간이 학생 화면에 표시되고, 끝나면 쓴 내용까지 자동 제출됩니다.</li>
          <li>제한시간이 있으면 <B>🚨 화면 이탈 감지</B>가 기본으로 켜집니다(아래 6·8장 참고).</li>
          <li>Classroom 연결이 되어 있으면 게시할 수업을 골라 <B>지금 게시</B> 또는 <B>예약 게시</B>합니다. 아니면 저장 후 대시보드의 <B>학생용 작성 링크</B>를 복사해 공유합니다.</li>
        </Steps>
        <Shot src="assignment-editor.jpg" alt="배정 만들기 화면" />
        <Tip tone="amber">
          Classroom에 처음 연결하면 구글이 <B>"Google에서 확인하지 않은 앱"</B> 경고를 띄웁니다. 학교에서 직접 운영하는 앱이라 구글 심사를 받지 않았기 때문이며,
          <B> 고급 설정</B>(또는 "고급")을 누른 뒤 맨 아래 <B>essay-hck.web.app(으)로 이동(안전하지 않음)</B>을 누르고 권한을 허용하면 됩니다.
        </Tip>
        <Shot src="classroom-unverified.png" alt="Classroom 연결 시 나오는 구글 경고 — 고급 설정 → 이동" />
        <Tip>배정 카드의 <B>복제</B>를 누르면 설정은 그대로, 제출물·Classroom 게시만 새로 하는 배정을 만들 수 있습니다(다른 반, 재시험 등).</Tip>
      </>
    )
  },
  {
    id: 'dashboard',
    title: '6. 대시보드 — 진행 확인과 화면 이탈 알림',
    body: (
      <>
        <p className="text-sm text-gray-700">배정 카드를 누르면 대시보드가 열립니다. 학생이 들어오면 표에 한 줄씩 생기고 실시간으로 갱신됩니다.</p>
        <Shot src="dashboard.jpg" alt="배정 대시보드" />
        <ul className="my-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700">
          <li><B>접속</B>: 보는 중 / 입력 중 / 다른 탭 / 오프라인이 실시간으로 표시됩니다.</li>
          <li><B>화면 이탈</B>(제한시간 평가만): 학생이 다른 탭·앱으로 가거나(2초 이상) 분할화면 등으로 다른 창을 쓴(5초 이상) 횟수와 누적 시간. 전체화면이 풀린 것만으로는 세지 않습니다. 이탈하는 순간 오른쪽 위에 <B>⚠ ○○○ 화면 이탈</B> 알림과 알림음이 나오고, 오른쪽 아래 <B>🚨 이탈 알림</B>에 목록이 쌓입니다. 알림을 누르면 그 학생 줄로 이동합니다. 대시보드 탭이 뒤에 있어도 탭 제목에 <B>(⚠N)</B>이 붙습니다.</li>
          <li><B>붙여넣기 비율</B>, <B>AI 의심 신호</B>: 직접 썼는지 판단하는 참고 지표입니다.</li>
          <li><B>메모</B>: 학생에게 보이지 않는 교사 메모(예: 감독 중 목격 내용).</li>
          <li><B>강제 제출</B>: 작성 중인 학생 화면을 즉시 잠그고 제출 처리합니다. <B>재열기</B>: 제출한 학생이 다시 고칠 수 있게 합니다(그 학생만 제한시간이 풀립니다. 화면 이탈 감지는 계속됩니다). <B>시간 재시작</B>: 결석 등으로 시간이 이미 끝난 학생에게 누른 순간부터 제한시간을 새로 줍니다(그 학생만, 쓰던 답안은 유지, 마감된 평가면 그 학생만 들어오도록 다시 열림).</li>
        </ul>
        <Tip tone="amber">이탈 알림은 <B>이 대시보드를 열어 둔 뒤</B> 생긴 이탈만 팝업으로 띄웁니다. 그 전 기록은 표의 "화면 이탈" 칸과 재생 화면에서 확인하세요.</Tip>
      </>
    )
  },
  {
    id: 'replay',
    title: '7. 재생 · 채점 · 점수 공개',
    body: (
      <>
        <Steps>
          <li>대시보드 표에서 학생 줄을 누르면 재생 화면이 열립니다.</li>
          <li><B>반 관리</B>(홈의 🏫 반): <B>Classroom에서 반 가져오기</B>로 수업을 골라 학년도 반과 명단을 서버에 둡니다. 배정은 지금처럼 여러 반을 묶어 한 번에 채점하고, 반 명단은 어느 컴퓨터에서 대시보드·채점 화면을 열어도 미참여·다른 반 학생을 바로 보여 줍니다. 대시보드의 <B>명단 다시 불러오기</B>를 누르면 반 명단도 새로 고쳐지고, 반이 없던 수업은 반이 새로 만들어집니다. 학년이 끝나면 반을 <B>보관</B>하세요(배정·답안·점수는 그대로).</li>
          <li><B>반별 성적표</B>: 반 관리에서 반의 <B>📊 성적표</B>를 누르면 그 반 학생 × 그 반이 들어간 채점 배정의 총점이 한 표로 나옵니다. 여러 반을 묶은 배정이어도 이 반 학생만 나오고, 점수는 대시보드와 같은 기준(기본점수 반영, 답안이 없으면 미참여 점수)입니다. 채점이 덜 된 칸은 <B>채점 중</B>, 제출하지 않은 칸은 <B>미제출</B>, 들어오지 않은 칸은 <B>미참여</B>로 보입니다. 위의 배정 이름을 눌러 성적에서 빼거나 넣을 수 있고, <B>엑셀로 받기</B>로 내려받습니다. 열 제목(학번·이름·배정·합계·%)을 누르면 정렬됩니다.</li>
          <li><B>여러 반 합쳐 보기</B>: 반 관리에서 반 카드의 체크를 두 개 이상 하고 <B>📊 합쳐 보기</B>를 누르면 고른 반 학생이 한 표에 모입니다. 반 칸과 반별 평균 백분율이 나오고, 그 반에 내지 않은 배정은 · 로 보이며 합계에 넣지 않습니다. 반마다 배정이 달라도 <B>%</B>(점수가 있는 배정 만점 대비)로 비교할 수 있습니다.</li>
          <li><B>나이스 양식 채우기</B>: 나이스 <B>수행평가 파일일괄등록</B>에서 내려받은 양식(.xlsx)을 성적표의 <B>🏫 나이스 양식 채우기</B>에서 고르면, 영역마다 비슷한 이름의 배정을 골라 두고(바꿀 수 있음) 점수를 채운 파일을 내려줍니다. 학생은 학번(예: 20124 → 1반 24번)과 이름이 모두 맞을 때만 채우고, 채점 중·미제출·미참여 칸은 비워 둡니다. 배정 만점과 영역 만점이 다르면 <B>환산</B>을 켤 수 있습니다. 올리기 전에 파일을 열어 한 번 확인하세요.</li>
          <li>다른 반 학생이 잘못 들어왔으면 <B>명단 불러오기</B>를 한 뒤 <B>명단에 없음</B>으로 나오는 학생 줄의 <B>제외</B>를 누르세요. 목록·채점·인쇄·결과 메일에서 빠집니다. 답안은 지워지지 않고 표 아래 <B>제외한 학생</B>에서 보거나 되돌릴 수 있습니다.</li>
          <li>한 학생이 <B>개인 계정과 학교 계정</B>으로 두 번 썼으면, 명단에 없음으로 나오는 개인 계정 줄의 <B>학교 계정으로 합치기</B>를 누릅니다. 학교 계정(이름이 같은 학생을 먼저 골라 둠)을 정하고 문항마다 쓸 답을 고르면, 고른 답이 학교 계정으로 모이고 개인 계정은 <B>제외한 학생</B>으로 갑니다. 개인 계정 답을 고른 문항은 다시 채점해야 합니다. 제외한 학생 목록의 <B>합치기 되돌리기</B>로 원래대로 돌릴 수 있습니다. 학교 계정으로 쓴 적이 없으면 미참여 학생의 <B>연결</B>을 쓰세요.</li>
          <li><B>🖨 인쇄</B>: 대시보드 위쪽 <B>전체 일괄 인쇄</B>(반 필터를 고르면 그 반만), 학생 이름 옆을 체크한 뒤 <B>선택한 N명 인쇄</B>, 학생 행의 <B>인쇄</B>, 재생 화면의 <B>🖨 인쇄 / PDF</B>로 결과물을 바로 인쇄합니다. 학생마다 새 페이지에서 시작하고 매 장 위에 학번·이름(·반), 아래에 학번·이름·쪽수가 찍히며, 학번 순으로 나옵니다(여러 명을 한꺼번에 인쇄하면 쪽수는 인쇄물 전체 기준). 인쇄 화면에서 문항 내용·양식 설명(공통 안내)·지문·점수 포함 여부를 고를 수 있습니다(양식 설명·지문은 학생마다 답안 앞에 들어갑니다). 학번은 학생 이름(예: 10101 홍길동, 10101-홍길동)에서 읽습니다.</li>
          <li><B>📊 공동 데이터 수집</B>: 배정 만들기에서 켜고 실험 설계(독립 변수·고정값·측정값·계산 열·반복·모둠 수)를 적습니다. 단진자·경사각 예시 설계를 불러와 고칠 수 있고, 어떤 실험이든 같은 틀로 만듭니다. 대시보드의 <B>📊 공동 데이터</B>에서 반을 추가하고 <B>모둠 편성 가져오기</B>로 학번·이름·점수 표를 붙여 넣으면 성적 상위권을 모둠마다 1명씩 넣고 나머지는 모둠 평균이 가장 고른 무작위 조합으로 나눕니다(🎲 다시 섞기, 지그재그도 선택 가능)(미리보기에 모둠별 평균, 점수는 저장하지 않음). Classroom에 게시한 배정은 수업 명단으로 반을 만들 수 있고, NEIS의 반/번호 형식도 붙여 넣을 수 있어요. 학생은 작성 화면의 <B>데이터 입력·보기</B>에서 모둠 칸을 채우고, 반 전체 데이터표를 보고 CSV·엑셀로 내려받아 외부 AI로 분석합니다. 교사는 행을 분석에서 제외(사유 기록)하고 <B>수집 마감</B>으로 값을 고정합니다. 보고서 양식에 <B>📊 공동 데이터</B> 섹션을 넣으면 학급 데이터표가 보고서에 들어갑니다.</li>
          <li>왼쪽은 <B>전체 작성 내용</B>(DOCX/PDF 내보내기), 오른쪽은 <B>작성 과정 로그</B> — 재생 버튼으로 글이 쓰인 과정을 그대로 볼 수 있고 붙여넣은 부분이 표시됩니다. 학생이 문항 위나 그림 위에 한 필기도 <B>✏️ 이 시점의 필기</B>에 획 순서대로 다시 그려집니다.</li>
          <li>제한시간 평가에서 이탈이 있었다면 <B>🚨 화면 이탈 기록</B>에 시각·유형·지속시간이 나옵니다.</li>
          <li><B>🖍 채점하기</B>(대시보드 위쪽): 같은 문항을 학생 순서대로 이어서 채점합니다. <B>0</B> 만점(한 번 더 누르면 지움), <B>1~9</B> 기준에 따른 점수, <B>X</B> 0점, <B>Enter</B> 다음 학생, <B>←</B> 이전 학생, <B>Z</B> 보고 있는 학생의 채점 되돌리기. 누르는 즉시 저장됩니다. 부분점수 방식(직접 입력·맞음/틀림·기준별 체크·단계)은 배정의 문항마다 따로 정하고, 채점 기준은 학생에게 보이지 않습니다. 점수를 공개하면 학생 화면에 빨간 색연필 표시가 함께 보입니다.</li>
          <li>채점 화면의 학생 목록에서 그 문항을 비워 둔 학생은 <B>답 없음</B>으로 표시되고, <B>답 없음 모두 0점</B>으로 한 번에 0점을 줄 수 있습니다. 제출하지 않은 학생(미제출)과 들어오지 않은 학생(미참여)은 목록 아래에 따로 나옵니다. 미참여는 대시보드에서 <B>명단 불러오기</B>를 했거나 <B>반 관리</B>에 그 수업의 반이 있을 때 보입니다.</li>
          <li>채점 화면에서 만들거나 고친 기준은 그 배정에만 저장됩니다. 같은 문항으로 다른 배정을 채점할 때는 <B>기준 가져오기</B>가 나타나고, <B>문항 세트에 저장</B>을 누르면 그 문항을 쓰는 모든 배정에 적용됩니다.</li>
          <li><B>채점 순서</B>(채점 화면 왼쪽 위): <B>문항별</B>은 한 문항을 학생 차례로, <B>학생별</B>은 한 학생의 답안 전체(가설·해석·원인 분석 등)를 이어 보며 문항을 차례로 채점합니다. 학생별에서는 <B>Enter</B>가 다음 문항(마지막이면 다음 학생), <B>↑↓</B>가 문항 이동입니다. 고른 순서는 이 브라우저에 기억됩니다.</li>
          <li><B>✏️ AI 채점 연계</B>(채점 화면): 보낼 문항을 고르고 <B>답안 파일 받기</B>를 누르면 문항·채점 기준·답안이 문항별로 묶인 파일이 받아집니다. 평소 쓰는 AI(ChatGPT·Gemini·Claude 등)에 첨부하고(문항에 그림이 있으면 그림도 함께), 받은 답을 다시 붙여 넣으면 <B>연필 표시로 제안</B>이 들어옵니다. AI가 빠뜨린 답안은 <B>남은 것만</B> 다시 보낼 수 있습니다. <B>A</B>를 누르면 그대로 확정되고, 다른 점수를 눌러도 됩니다. 학생 이름·학번 대신 번호만 보내고 제안은 이 브라우저에만 보관합니다. 공동 데이터·실험 도구를 쓴 배정은 <B>공동 데이터·실험 결과 함께 보내기</B>가 켜져 있어, 학생마다 자기 반 데이터표와 모둠 실험 결과(숫자는 파일 안에, 그래프는 <B>그림 받기</B>로)가 함께 들어갑니다. 그림 위에 답하는 문항은 쓸 수 없습니다. 학생 답안을 외부 AI에 넣어도 되는지 학교 지침을 먼저 확인하세요.</li>
          <li>"서술형 평가-문항"이면 아래 채점 칸에 문항별 점수를 넣고 <B>점수 저장</B>. 학생은 <B>학생에게 공개</B>를 눌러야 점수를 볼 수 있습니다(대시보드의 <B>점수 전체 공개</B>로 한 번에 공개도 가능). 대시보드의 <B>채점 이유도</B>가 켜져 있으면 고른 감점 항목과 기준별 충족 여부도 점수와 함께 보입니다. 모범답안은 보이지 않습니다.</li>
          <li><B>기본점수</B>(대시보드 학생 표 위): 제출한 학생의 총점이 기본점수보다 낮으면 기본점수로 올립니다(답을 쓰지 않고 제출한 학생도 같습니다). 모든 문항을 채점한 학생에게만 적용되고, 미제출 학생은 올리지 않습니다. 문항별 점수는 그대로 남으며, 학생의 결과 화면과 메일에는 원래 합계와 기본점수 적용이 함께 나옵니다. 배정마다 따로 정합니다.</li>
          <li><B>🎓 Classroom 점수</B>(대시보드 위, 이 앱으로 Classroom에 게시한 배정만): 다 채점한 학생의 총점(기본점수 반영)과 미참여 점수를 Classroom 과제의 <B>임시 점수</B>로 넣습니다. 보내기 전에 학생마다 보낼 점수를 보여 주고, 과제 만점이 다르면 배점 합계로 맞춥니다. 학생에게는 Classroom에서 <B>반환</B>해야 보입니다. 채점이 덜 된 학생은 보내지 않으니 다 채점한 뒤 다시 누르면 됩니다. Classroom에서 직접 만든 과제는 Google 제한으로 점수를 넣을 수 없습니다.</li>
          <li><B>미참여 학생 점수</B>: 한 번도 들어오지 않은 학생은 <B>명단 불러오기</B> 뒤 표에서 이름을 체크하고, 표 위 <B>미참여 점수</B>에 점수를 적어 <B>선택한 N명에게 주기</B>를 누르세요. 점수를 준 미참여 학생은 <B>결과 메일</B> 목록에도 나와 총점을 메일로 보낼 수 있습니다(답안이 없어 확인 링크는 빠집니다). 메일을 보내기 전에는 선생님만 볼 수 있고, 학생이 나중에 응시하면 응시한 답안의 점수를 씁니다. 선생님이 학생 화면을 열어 보며 만든 답안은 목록에 나오지 않습니다.</li>
          <li><B>✉ 결과 메일</B>(대시보드 위쪽): 모든 문항을 채점한 학생에게 총점과 문항별 색연필 표시·점수·채점 이유를 선생님의 Gmail에서 한 명씩 보냅니다. 처음 한 번 <B>Gmail 연결</B>에서 이메일 보내기를 허용하고, <B>나에게 테스트</B>로 먼저 확인하세요. <B>결과 확인 링크만</B> 보낼 수도 있습니다. 메일의 <B>내 답안에서 확인하기</B>는 점수와 답안을 읽기만 하는 결과 페이지를 엽니다(나에게 온 테스트 메일에서 누르면 그 학생에게 보일 화면이 나옵니다). 메일을 받는 학생에게는 학생 화면의 점수도 함께 공개되고, 이미 보낸 학생은 <B>N회 보냄</B>으로 표시됩니다. 반 필터를 고르면 그 반만 나옵니다.</li>
          <li><B>📝 피드백 달기</B>를 누르면 답안이 넓게 펼쳐집니다. 문장을 드래그하거나 그림·표·수식을 클릭해 <B>포스트잇</B>을 붙이세요(색 선택, 클릭해서 수정, ✕로 삭제, ∑로 수식 입력, 윗줄을 끌어 이동, 오른쪽 아래 모서리를 끌어 크기 조절, ↺로 원래 자리). <B>피드백 공개</B>를 눌러야 학생이 과제 링크에서 자기 답안 위 포스트잇을 볼 수 있습니다(대시보드의 <B>피드백 전체 공개</B>로 한 번에 공개도 가능). 모든 과제 유형에서 쓸 수 있습니다. 공개 후 학생을 <B>재열기</B>해 고치게 하면, 학생은 피드백 받은 답안 위에서 포스트잇을 보며 고치고, 교사는 재생 화면의 <B>🔍 수정 비교</B>로 지운 부분(빨강)·추가한 부분(초록)과 포스트잇별 고침/그대로를 확인할 수 있습니다.</li>
        </Steps>
        <Shot src="replay-grading.jpg" alt="재생 화면 — 채점 칸과 화면 이탈 기록(제한시간 평가)" />
        <Shot src="replay.jpg" alt="재생 화면 — 작성 과정 로그와 재생 막대, 이 시점의 필기" />
      </>
    )
  },
  {
    id: 'tablet',
    title: '8. 시험 전 태블릿 준비 (다른 탭·앱 차단)',
    body: (
      <>
        <Tip tone="red">
          웹페이지는 보안상 <B>학생 태블릿의 다른 탭을 닫거나, 열려 있는지 확인하거나, 막을 수 없습니다.</B>
          그래서 이 앱은 <B>① 전체화면으로 시작하게 하고 ② 벗어나면 감지해 알리는</B> 방식입니다.
          완전히 막으려면 아래의 기기 자체 기능을 시험 전에 켜도록 안내하세요.
        </Tip>
        <h4 className="mt-4 text-sm font-bold text-gray-800">공통 — 시작 전 안내</h4>
        <ul className="my-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li>시험과 관계없는 탭·앱은 모두 닫고, 알림(메신저 등)은 방해 금지 모드로 끕니다.</li>
          <li>과제 링크로 들어가 <B>전체화면으로 시작하기</B>를 누릅니다. 다른 앱·탭으로 가면 경고창이 뜨고 선생님께 기록됩니다. 전체화면이 풀리면 다시 전체화면으로 돌아가라는 안내만 나옵니다(기록되지 않음).</li>
          <li>답안에 사진을 첨부할 때 열리는 사진 선택 창은 이탈로 치지 않습니다.</li>
        </ul>
        <h4 className="mt-4 text-sm font-bold text-gray-800">안드로이드 (갤럭시탭 등)</h4>
        <ul className="my-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li><B>앱 설치(권장)</B>: Chrome에서 이 사이트를 연 뒤 메뉴(⋮) → <B>앱 설치</B>(또는 "홈 화면에 추가"). 설치하면 탭·주소창이 없는 전체화면 앱으로 열립니다.</li>
          <li><B>화면 고정(가장 확실)</B>: 설정 → 보안 및 개인정보 보호 → 기타 보안 설정 → <B>앱 고정</B> 켜기 → 최근 앱 화면에서 평가 앱 아이콘을 눌러 <B>이 앱 고정</B>. 해제하려면 뒤로+최근 앱 버튼을 함께 길게 누릅니다(기종마다 메뉴 이름이 조금 다를 수 있습니다).</li>
        </ul>
        <h4 className="mt-4 text-sm font-bold text-gray-800">아이패드</h4>
        <ul className="my-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li><B>사용법 유도(가장 확실)</B>: 설정 → 손쉬운 사용 → <B>사용법 유도</B> 켜기(암호 설정) → 평가 화면에서 <B>상단(또는 홈) 버튼을 세 번</B> 눌러 시작. 끝낼 때도 세 번 누르고 암호 입력.</li>
          <li>아이패드는 전체화면을 쓰지 않습니다(Safari가 키보드 입력·확대/축소 중에 전체화면을 스스로 풀어버리기 때문). 다른 앱·탭으로 가면 감지·기록은 됩니다.</li>
        </ul>
        <Shot src="student-start.jpg" alt="학생 화면 — 평가 시작(전체화면) 안내" />
        <Shot src="student-warning.jpg" alt="학생 화면 — 화면 이탈 경고" />
      </>
    )
  },
  {
    id: 'students',
    title: '9. 학생 화면 안내',
    body: (
      <ul className="my-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700">
        <li>학생은 공유된 링크로 들어와 학교 구글 계정으로 로그인합니다. 개인 계정으로 들어오면 <B>학번과 이름</B>을 한 번 입력합니다.</li>
        <li>쓰는 내용은 자동 저장됩니다(오른쪽 위 저장 상태 표시). 창을 닫았다가 다시 들어와도 이어서 쓸 수 있습니다.</li>
        <li>수식은 편집기의 수식 버튼으로, 표는 ▦ 버튼으로 넣습니다. 계산기가 켜진 배정은 오른쪽(좁은 화면에서는 🧮 버튼)에 공학용 계산기가 있습니다.</li>
        <li><B>제출하기</B>를 누르면 선생님이 다시 열어주기 전까지 고칠 수 없습니다.</li>
      </ul>
    )
  }
]

export default function HelpPage() {
  const navigate = useNavigate()
  const { user, userRole } = useAuth()
  const isStaff = userRole === 'teacher' || userRole === 'super_admin'
  // 로그인 없이도 열리는 페이지라 돌아갈 곳이 사용자마다 다르다.
  const backTo = !user ? '/login' : isStaff ? '/admin' : '/'
  const [active, setActive] = useState(SECTIONS[0].id)

  // 스크롤 위치에 맞춰 목차 강조
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) setActive(visible[0].target.id)
    }, { rootMargin: '-80px 0px -60% 0px' })
    SECTIONS.forEach(s => { const el = document.getElementById(s.id); if (el) observer.observe(el) })
    return () => observer.disconnect()
  }, [])

  function jump(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="min-h-screen bg-canvas">
      <AppHeader title="❓ 사용법" onBack={() => navigate(backTo)}>
        {!user && (
          <button
            onClick={() => navigate('/login')}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            로그인
          </button>
        )}
      </AppHeader>

      {/* 좁은 화면: 가로 스크롤 목차 */}
      <nav className="sticky top-[53px] z-[9] flex gap-1.5 overflow-x-auto border-b border-gray-200 bg-white px-4 py-2 lg:hidden">
        {SECTIONS.map(s => (
          <button
            key={s.id}
            onClick={() => jump(s.id)}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs ${active === s.id ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-500'}`}
          >
            {s.title.replace(/^\d+\.\s*/, '').split(' — ')[0]}
          </button>
        ))}
      </nav>

      <div className="mx-auto flex max-w-5xl gap-8 px-4 py-6">
        <nav className="sticky top-20 hidden h-fit w-56 shrink-0 lg:block">
          <ul className="space-y-0.5">
            {SECTIONS.map(s => (
              <li key={s.id}>
                <button
                  onClick={() => jump(s.id)}
                  className={`w-full rounded-lg px-3 py-1.5 text-left text-sm ${active === s.id ? 'bg-indigo-50 font-semibold text-indigo-700' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  {s.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0 flex-1 space-y-6">
          {SECTIONS.map(s => (
            <section key={s.id} id={s.id} className="scroll-mt-28 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
              <h2 className="mb-3 text-lg font-bold text-gray-900">{s.title}</h2>
              {s.body}
            </section>
          ))}
        </main>
      </div>
    </div>
  )
}

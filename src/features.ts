/**
 * 화면에 보일 부가 기능 (docs/report-2026-12-focus.md).
 * false 인 기능은 메뉴·링크·화면 구역에서 빠진다. 서버 기능과 저장된 데이터, 화면 코드는 그대로라
 * true 로 바꾸면 다시 나타난다.
 */
export const FEATURES = {
  /** OOTD 거울 셀카 기록 · 캘린더 (코디 화면의 "OOTD 캘린더" 전환) */
  ootd: false,
  /** 여행 짐 싸기 */
  travel: false,
  /** 프로필: 퍼스널 컬러·체형 진단, 피팅룸(콜라주·가상 피팅) */
  profile: false,
  /** 옷장 리포트 */
  report: false,
  /** 오늘 화면의 시밀러룩·커플룩 */
  similarLook: false,
  /** 코디를 사진 한 장으로 공유 */
  share: false,
} as const;

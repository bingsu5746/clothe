/** 키워드가 데이트 상황인지 (오늘 추천·착용 기록 태그에서 같이 쓴다) */
export function isDateKeyword(keywords: string): boolean {
  return /데이트|여친|여자친구|남친|남자친구|소개팅|기념일/.test(keywords);
}

/** 데이트 착용 기록에 붙이는 상황 태그 */
export const DATE_TAG = "데이트";

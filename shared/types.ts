export const CATEGORIES = ["outer", "top", "bottom", "dress", "shoes", "bag", "accessory"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  outer: "아우터",
  top: "상의",
  bottom: "하의",
  dress: "원피스",
  shoes: "신발",
  bag: "가방",
  accessory: "액세서리",
};

/** 카테고리별 자주 쓰는 세부 종류 (등록 화면에서 한 번에 고르기 · 옷장 필터 · AI 태깅 기준) */
export const SUB_CATEGORY_PRESETS: Record<Category, string[]> = {
  outer: ["코트", "패딩", "재킷", "블레이저", "가디건", "점퍼", "트렌치코트", "베스트"],
  top: ["티셔츠", "셔츠", "니트", "맨투맨", "후드티", "블라우스", "폴로셔츠", "나시"],
  bottom: ["청바지", "슬랙스", "면바지", "반바지", "스커트", "조거팬츠", "레깅스"],
  dress: ["원피스", "점프수트"],
  shoes: ["스니커즈", "로퍼", "구두", "부츠", "샌들", "슬리퍼", "운동화"],
  bag: ["백팩", "토트백", "숄더백", "크로스백", "클러치", "에코백", "지갑"],
  accessory: ["벨트", "시계", "모자", "안경", "선글라스", "목걸이", "반지", "팔찌", "귀걸이", "스카프·머플러", "넥타이", "양말", "장갑"],
};

export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const SEASON_LABEL: Record<Season, string> = { spring: "봄", summer: "여름", fall: "가을", winter: "겨울" };

export interface Item {
  id: string;
  name: string;
  brand: string | null;
  category: Category;
  sub_category: string | null;
  colors: string[];
  material: string | null;
  fit: string | null;
  season: Season[];
  style_tags: string[];
  warmth: number | null;
  image_key: string | null;
  original_shop_url: string | null;
  purchase_price: number | null;
  wear_count: number;
  last_worn_date: string | null;
  notes: string | null;
  /** AI 태깅 상태: pending = 사진만 올렸고 AI가 정보를 채우는 중, failed = AI가 못 읽음(직접 입력 필요), null = 끝남 */
  ai_status: "pending" | "failed" | null;
  /** 세탁 중 (빨래 바구니). true면 코디 추천에서 뺀다 */
  laundry: boolean;
  created_at: string;
}

/** POST /items/:id/autotag 응답 */
export interface AutotagResult {
  item: Item;
  /** 이번에 AI가 정보를 채웠는지 (이미 끝났거나 직접 고친 옷이면 false) */
  tagged: boolean;
}

/** AI 쇼핑 추천: 지금 옷장에 더하면 좋은 옷 */
export interface ShoppingPick {
  name: string;
  category: Category;
  colors: string[];
  /** 왜 이 옷인지 (옷장의 빈 곳, 퍼스널 컬러·체형 등) */
  reason: string;
  /** 같이 입을 수 있는 내 옷 id */
  pairs_with_item_ids: string[];
  /** 이 옷을 사면 새로 생기는 코디 수 (AI 추정) */
  new_outfits: number;
  /** 1 = 가장 먼저, 3 = 여유 있을 때 */
  priority: 1 | 2 | 3;
  /** 쇼핑몰 검색어 */
  search_query: string;
  links: ShoppingLink[];
}

export interface ShoppingAdvice {
  summary: string;
  picks: ShoppingPick[];
  profile_used: boolean;
  generated_at: string;
}

export interface Outfit {
  id: string;
  name: string;
  item_ids: string[];
  source: "manual" | "ai" | "reference";
  reason: string | null;
  tags: string[];
  /** 대표 사진 (피팅룸 콜라주 보드에서 만든 그림). 없으면 null → 옷 사진 묶음으로 보여 준다 (2026-11-16 추가) */
  cover_image_key: string | null;
  created_at: string;
}

export interface InspirationPiece {
  category: Category;
  description: string;
  colors: string[];
  matched_item_ids: string[];
  wishlist_id?: string | null;
}

export interface InspirationAnalysis {
  summary: string;
  pieces: InspirationPiece[];
}

export interface Inspiration {
  id: string;
  /** photo = 밖에서 가져온 코디 사진(열면 자동 분석), collage = 예전 버전에서 콜라주 보드로 만든 그림(자동 분석 안 함) */
  kind: "photo" | "collage";
  image_key: string;
  source_url: string | null;
  note: string | null;
  analysis: InspirationAnalysis | null;
  /** 사진 지문 (shared/phash.ts). 아직 계산하지 않았으면 null */
  phash: string | null;
  created_at: string;
}

/** POST /inspirations 응답: 이미 있는 사진이면 duplicate=true 와 기존 스크랩 */
export interface InspirationCreateResult extends Inspiration {
  duplicate?: boolean;
}

/** PUT /inspirations/:id/phash 응답 */
export interface PhashBackfillResult {
  /** 남긴 스크랩 id (이 사진이거나, 이 사진과 겹친 기존 사진) */
  kept_id: string;
  /** 겹쳐서 지운 스크랩 id들 */
  removed_ids: string[];
}

export interface WishlistItem {
  id: string;
  name: string;
  category: Category | null;
  description: string | null;
  colors: string[];
  estimated_price: number | null;
  image_key: string | null;
  image_url: string | null;
  shop_url: string | null;
  reference_id: string | null;
  status: "wanted" | "bought" | "dropped";
  bought_item_id: string | null;
  created_at: string;
}

export interface Weather {
  date: string;
  location_name: string | null;
  temp_min: number;
  temp_max: number;
  temp_now: number | null;
  diurnal_range: number;
  precip_probability: number | null;
  weather_code: number | null;
  description: string;
}

export interface SuggestedOutfit {
  title: string;
  item_ids: string[];
  reason: string;
}

export interface ItemTagging {
  name: string;
  category: Category;
  sub_category: string;
  colors: string[];
  material: string;
  fit: string;
  season: Season[];
  style_tags: string[];
  warmth: number;
}

export interface UrlImport {
  name: string | null;
  brand: string | null;
  price: number | null;
  image_url: string | null;
  url: string;
  /** 상품 페이지의 분류(JSON-LD category, 빵부스러기, 상품명)로 추정한 카테고리. 모르면 null (2026-11-16 추가) */
  category: Category | null;
}

// ───────────────────────── 아래는 2차 기능에서 추가된 타입 (기존 타입은 그대로) ─────────────────────────

/** 구매 링크 (위시리스트 recommended_links, /shopping/search 의 links) */
export interface ShoppingLink {
  title: string;
  url: string;
  /** naver_search | musinsa_search | 29cm_search = 검색 결과로 가는 링크, naver_item = 네이버 쇼핑 API가 찾은 상품, custom = 직접 넣은 링크 */
  source: "naver_search" | "musinsa_search" | "29cm_search" | "naver_item" | "custom";
  price: number | null;
  image_url: string | null;
  mall: string | null;
}

/** 네이버 쇼핑 검색 API 결과 한 건 */
export interface ShoppingResult {
  title: string;
  url: string;
  image_url: string | null;
  /** 최저가(원). 정보가 없으면 null */
  price: number | null;
  mall: string | null;
  brand: string | null;
  category: string[];
  product_id: string | null;
}

export interface ShoppingSearch {
  query: string;
  /** naver = 네이버 쇼핑 API 결과 있음, links = 키가 없거나 실패해서 검색 링크만 */
  source: "naver" | "links";
  naver_enabled: boolean;
  results: ShoppingResult[];
  links: ShoppingLink[];
  /** 네이버 API가 꺼져 있거나 실패한 이유 (없으면 null) */
  notice: string | null;
}

export interface PaletteColor {
  hex: string; // #RRGGBB (대문자)
  name: string;
}

export const COLOR_SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type ColorSeason = (typeof COLOR_SEASONS)[number];
/** 사계절 기본 라벨 */
export const COLOR_SEASON_LABEL: Record<ColorSeason, string> = { spring: "봄 웜", summer: "여름 쿨", autumn: "가을 웜", winter: "겨울 쿨" };
export const COLOR_SUB_TONES = ["라이트", "브라이트", "뮤트", "딥"] as const;
export type ColorSubTone = (typeof COLOR_SUB_TONES)[number];
export type Undertone = "warm" | "cool" | "neutral";
export const UNDERTONE_LABEL: Record<Undertone, string> = { warm: "웜톤", cool: "쿨톤", neutral: "뉴트럴" };
export type Confidence = "high" | "medium" | "low";

export interface ColorSamples {
  skin?: string | null;
  hair?: string | null;
  eye?: string | null;
}

export interface ColorAnalysis {
  season: ColorSeason;
  sub_tone: ColorSubTone | null;
  /** 화면에 보여 줄 이름. 예: "가을 웜 뮤트" */
  label: string;
  undertone: Undertone;
  summary: string;
  skin_hex: string | null;
  hair_hex: string | null;
  eye_hex: string | null;
  /** client = 브라우저가 화이트밸런스 보정 후 뽑은 값, ai = Gemini가 사진에서 추정한 값 */
  hex_source: "client" | "ai";
  best_colors: PaletteColor[];
  worst_colors: PaletteColor[];
  tips: string[];
  confidence: Confidence;
  /** 조명/화장 등 때문에 결과가 달라질 수 있는 점 (없으면 빈 문자열) */
  caveat: string;
  image_key: string;
  analyzed_at: string;
}

export const BODY_TYPES = ["straight", "wave", "natural"] as const;
export type BodyType = (typeof BODY_TYPES)[number];
export const BODY_TYPE_LABEL: Record<BodyType, string> = { straight: "스트레이트", wave: "웨이브", natural: "내추럴" };

export interface BodyAnalysis {
  body_type: BodyType;
  body_type_label: string;
  /** 어깨너비, 상·하체 비율 등 요약 */
  proportions: string;
  features: string[];
  fit_tips: string[];
  avoid: string[];
  confidence: Confidence;
  caveat: string;
  image_key: string;
  analyzed_at: string;
}

export interface Profile {
  height_cm: number | null;
  weight_kg: number | null;
  face_image_key: string | null;
  body_image_key: string | null;
  /** 가상 피팅/콜라주에 쓰는 전신(마네킹) 사진들. 첫 번째가 기본 */
  mannequin_images: string[];
  /** color_analysis.label 과 같음 (없으면 null) */
  personal_color: string | null;
  body_type: BodyType | null;
  best_colors: PaletteColor[];
  worst_colors: PaletteColor[];
  color_analysis: ColorAnalysis | null;
  body_analysis: BodyAnalysis | null;
  /** 얼굴 사진을 바꿔서 진단 결과가 지금 사진과 다를 때 true */
  color_analysis_stale: boolean;
  body_analysis_stale: boolean;
  /** 진단/키/몸무게가 바뀔 때마다 1씩 증가 (AI 캐시 키에 사용) */
  version: number;
  updated_at: string | null;
}

/** 장롱템 (오래 안 입었거나 1회당 가격이 높은 옷) */
export interface DormantItem {
  item_id: string;
  reasons: ("never_worn" | "long_unworn" | "high_cpw")[];
  /** 화면에 보여 줄 한 줄 설명 */
  reason: string;
  /** 마지막으로 입은 뒤(한 번도 안 입었으면 등록한 뒤) 지난 날 수 */
  days_idle: number | null;
  /** 1회 착용당 가격 (가격을 모르면 null) */
  cpw: number | null;
  score: number;
}

export interface TodayResult {
  weather: Weather | null;
  briefing: string;
  outfits: SuggestedOutfit[];
  /** 이번 추천에서 AI에게 "하나 섞어 달라"고 넘긴 장롱템 후보 */
  dormant: DormantItem[];
  /** 프롬프트에 프로필(퍼스널 컬러/체형)이 반영됐는지 */
  profile_used: boolean;
}

export interface SimilarLookResult {
  mode: "similar" | "couple";
  /** 상대 옷차림 요약 */
  partner_summary: string;
  outfits: SuggestedOutfit[];
  cached: boolean;
}

export interface WishCombos {
  verdict: string;
  similar_item_ids: string[];
  outfits: SuggestedOutfit[];
}

export interface ValidationPart {
  /** 이 항목 점수. 프로필이 없어 평가하지 못하면 null */
  score: number | null;
  max: number;
  available: boolean;
  comment: string;
}

export interface PurchaseValidation {
  /** 0~100 */
  score: number;
  /** 강력 추천 | 추천 | 고민 필요 | 비추천 */
  label: string;
  verdict: string;
  breakdown: {
    duplicate: ValidationPart & { similar: { item_id: string; level: "same" | "similar" }[] };
    synergy: ValidationPart & { new_outfit_count: number; outfits: SuggestedOutfit[] };
    personal_color: ValidationPart & { level: "best" | "good" | "neutral" | "poor" | "worst" | null };
    body_fit: ValidationPart & { level: "great" | "good" | "neutral" | "poor" | null };
  };
  validated_at: string;
  /** 판독 뒤에 옷장이나 프로필이 바뀌어서 다시 판독하는 게 좋을 때 true */
  stale: boolean;
}

/** GET /wishlist 응답에 추가된 필드 (기존 WishlistItem 필드는 그대로) */
export interface WishlistItemV2 extends WishlistItem {
  validator_score: number | null;
  validator_comment: string | null;
  validation: PurchaseValidation | null;
  recommended_links: ShoppingLink[];
}

export interface OutfitLog {
  id: string;
  worn_date: string; // YYYY-MM-DD
  outfit_id: string | null;
  item_ids: string[];
  weather_summary: string | null;
  selfie_key: string | null;
  rating: number | null; // 1~5
  occasion_tags: string[];
  note: string | null;
  created_at: string;
}

export interface OotdCandidate {
  item_id: string;
  /** 0~1 */
  confidence: number;
}

export interface OotdPiece {
  category: Category;
  description: string;
  /** 확신이 높은 순. 옷장에 비슷한 게 없으면 빈 배열 */
  candidates: OotdCandidate[];
}

export interface OotdAnalysis {
  image_key: string;
  summary: string;
  pieces: OotdPiece[];
  /** 각 piece에서 확신 0.5 이상인 1순위 후보만 모은 것 (기록 화면의 기본 선택값) */
  suggested_item_ids: string[];
  /** 후보 옷 사진까지 보내 한 번 더 확인했는지 */
  verified: boolean;
  analyzed_at: string;
  cached: boolean;
}

export interface TripDayWeather {
  date: string;
  temp_min: number;
  temp_max: number;
  precip_probability: number | null;
  weather_code: number | null;
  description: string;
}

export interface TripWeather {
  /** forecast = 전 일정 예보 있음, partial = 일부 날짜만, unavailable = 예보 없음(계절/메모 기준으로 계획) */
  status: "forecast" | "partial" | "unavailable";
  message: string;
  location_name: string | null;
  days: TripDayWeather[];
}

export interface TripDayPlan {
  day: number; // 1부터
  date: string;
  item_ids: string[];
  note: string;
}

export interface TripPlan {
  summary: string;
  capsule_item_ids: string[];
  days: TripDayPlan[];
  tips: string[];
  weather: TripWeather;
  generated_at: string;
}

export interface ChecklistEntry {
  id: string;
  kind: "item" | "extra";
  item_id: string | null;
  label: string;
  packed: boolean;
  /** plan = 캡슐 옷, ai = AI가 제안한 준비물, user = 직접 추가 */
  source: "plan" | "ai" | "user";
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  location_name: string | null;
  lat: number | null;
  lon: number | null;
  start_date: string;
  end_date: string;
  notes: string | null;
  plan: TripPlan | null;
  checklist: ChecklistEntry[];
  created_at: string;
  updated_at: string;
}

export type TryOnStatusValue = "queued" | "processing" | "succeeded" | "failed";

export interface TryOnAvailability {
  available: boolean;
  provider: "replicate" | "gemini" | null;
  model: string | null;
  /** 사용할 수 없을 때의 이유 (한국어). 사용할 수 있으면 null */
  reason: string | null;
  /** 켜는 방법 안내 (한국어). 사용할 수 있으면 null */
  setup_hint: string | null;
}

export interface TryOn {
  id: string;
  status: TryOnStatusValue;
  provider: "replicate" | "gemini";
  model: string;
  person_image_key: string;
  garment_image_key: string;
  garment_item_id: string | null;
  garment_wish_id: string | null;
  category: Category | null;
  result_image_key: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

/** POST /items/wear 응답 (items, worn_date는 2026-11-16에 추가된 필드) */
export interface WearResult {
  ok: true;
  log_id: string;
  duplicate: boolean;
  /** 실제로 기록된 날짜 (date를 생략하면 서버의 한국 기준 오늘) */
  worn_date: string;
  /** 이 기록에 들어 있는 옷의 갱신된 상태 (wear_count, last_worn_date 포함) */
  items: Item[];
}

/** GET /status: 선택·외부 기능이 켜져 있는지 (시크릿 값은 절대 내려주지 않음) */
export interface AppStatus {
  /** Gemini (옷 태깅, 코디 추천, 진단, 판독, OOTD 매칭 등 모든 AI 기능) */
  ai: { configured: boolean; model: string };
  tryon: TryOnAvailability;
  shopping: { naver_enabled: boolean };
  /** iOS 단축어 webhook (SHORTCUT_TOKEN) */
  shortcut: { configured: boolean };
}

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface Checklist {
  id: string;
  title: string;
  items: ChecklistItem[];
  created_at: string;
}

/** 처음 열 때 만들어 두는 기본 체크리스트 (지우거나 고쳐도 다시 만들지 않는다) */
export const DEFAULT_CHECKLISTS: { title: string; items: string[] }[] = [
  {
    title: "데이트 전",
    items: [
      "오늘 코디 정하기 (날씨 확인)",
      "옷 구김·보풀·얼룩 확인",
      "신발 깨끗한지 확인",
      "머리 손질",
      "면도·눈썹 정리",
      "손톱 정리",
      "양치·가글",
      "향수 (손목·목에 1~2번만)",
      "립밤",
      "지갑·카드·신분증",
      "휴대폰 충전 · 보조배터리",
      "물티슈·손수건",
      "식당·영화 예약 시간 확인",
      "비 예보면 우산",
      "선물·편지 (있으면)",
      "나가기 전에 거울 한 번 더",
    ],
  },
];

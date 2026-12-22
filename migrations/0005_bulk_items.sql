-- 5차: 옷장 사진 여러 장 한 번에 등록
-- 이 파일은 Worker가 첫 요청 때 직접 적용한다 (worker/lib/migrate.ts). 이미 있는 컬럼은 건너뛴다.

-- AI 태깅 상태: 0 = 끝남(또는 직접 입력), 1 = 사진만 올리고 AI가 이름·카테고리·색을 채우기를 기다리는 중, 2 = AI가 못 읽음(직접 입력 필요)
ALTER TABLE items ADD COLUMN ai_pending INTEGER NOT NULL DEFAULT 0;

-- 옷 사진 지문 (shared/phash.ts). 같은 옷 사진을 두 번 등록하지 않게. 예전 옷은 NULL
ALTER TABLE items ADD COLUMN phash TEXT;

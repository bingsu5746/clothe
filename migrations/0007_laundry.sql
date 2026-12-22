-- 7차: 세탁 중 표시 (빨래 바구니에 있는 옷은 추천에서 뺀다)
-- 이 파일은 Worker가 첫 요청 때 직접 적용한다 (worker/lib/migrate.ts). 이미 있는 컬럼은 건너뛴다.
ALTER TABLE items ADD COLUMN laundry INTEGER NOT NULL DEFAULT 0;

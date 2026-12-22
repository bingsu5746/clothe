-- 7차: 세탁 중 표시 — 사용자 요청으로 기능을 지웠다 (2026-12). 운영 DB에 이미 적용돼서 파일과 칸은 남겨 두고 아무 코드도 쓰지 않는다.
-- 이 파일은 Worker가 첫 요청 때 직접 적용한다 (worker/lib/migrate.ts). 이미 있는 컬럼은 건너뛴다.
ALTER TABLE items ADD COLUMN laundry INTEGER NOT NULL DEFAULT 0;

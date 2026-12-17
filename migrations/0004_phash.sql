-- 4차: 스크랩 사진 지문 (겹치는 사진 자동 정리, shared/phash.ts)
-- 이 파일은 Worker가 첫 요청 때 직접 적용한다 (worker/lib/migrate.ts). 이미 있는 컬럼은 건너뛴다.

-- 사진 지문. 브라우저가 계산해서 보낸다. 예전 사진은 NULL → 앱이 스크랩 목록을 열 때 채운다.
ALTER TABLE inspirations ADD COLUMN phash TEXT;

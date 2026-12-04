# 책사이 실행과 운영 준비

## 내 PC에서 전체 거래 시연

Node.js 24, pnpm 11.25.0, Supabase CLI v2와 Docker 호환 런타임을 준비한다. Windows에서는 Docker Desktop의 Linux 컨테이너와 WSL 2 백엔드를 사용한다. 이 저장소 루트에서 실행한다.

```sh
pnpm install --frozen-lockfile
supabase start
node scripts/local-env.mjs
node --env-file=.env.local scripts/seed-demo.mjs
pnpm dev --hostname 127.0.0.1
```

웹은 http://127.0.0.1:3000, 로컬 데이터 관리 화면은 http://127.0.0.1:55323, 테스트 인증 메일함은 http://127.0.0.1:55324 에서 연다. 이메일 링크 인증은 가입할 때 사용한 브라우저에서 마친다. 기존 .env.local이 있으면 생성 스크립트는 중단한다. 현재 파일의 연결 대상과 55321 포트를 직접 확인한다. 종료 시 이 폴더에서 `supabase stop`을 실행하면 로컬 데이터가 보존된다.

시연 소유자는 owner@booksai.test, 대여자는 borrower@booksai.test, 추가 학생은 extra@booksai.test, 타 대학 학생은 outsider@other-booksai.test, 운영자는 admin@booksai.test다. 비밀번호는 실행할 때 생성되어 이 PC의 .env.test.local에만 저장된다. 두 브라우저 프로필이나 시크릿 창을 이용해 서로 다른 계정으로 로그인한다. 로컬 테스트 데이터 32개 판본, 36권과 예시 거래가 생성된다.

## 학생 두 명이 각자 스마트폰으로 접속하는 환경

1. Supabase에서 책사이 전용 프로젝트를 만든다. 프로젝트 URL 및 publishable key를 해당 프로젝트의 Connect 대화상자에서 확인한다. 데이터베이스 비밀번호와 서버 역할 키는 비밀번호 관리자에 보관한다.
2. CLI에서 `supabase login` 후 `supabase link --project-ref <책사이의-project-ref>`를 실행한다. 대상 프로젝트 이름과 ref를 대조한 뒤 `supabase db push --dry-run`, `supabase db push`로 버전 관리된 마이그레이션을 적용한다. 개발 전용 seed는 로컬에서만 실행한다.
3. Vercel에서 **Add New → Project**를 선택하고 GitHub App 설치 범위를 BookSai 한 곳에 허용한다. 기존 저장소를 가져오고 Next.js 프리셋, Node.js 24, 루트 디렉터리를 선택한다. Preview와 Production에 각각 전용 Supabase 프로젝트의 값을 입력한다. `.env.example`에는 변수 이름만 들어 있다.
4. 공개 변수 NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_SITE_URL(배포한 HTTPS 원점)을 설정한다. 서버에만 SUPABASE_SERVICE_ROLE_KEY와 길고 무작위인 CRON_SECRET을 등록한다. 배포 URL이 정해지면 Supabase **Authentication → URL Configuration**에서 Site URL과 정확한 `https://<도메인>/auth/callback`을 등록하고 재배포한다.
5. Supabase Auth의 이메일 제공자에서 이메일 확인을 켠다. 실제 학교 계정으로 메일을 보내려면 지원하는 SMTP 서비스에 가입하고 발신 도메인 DNS를 인증한 뒤 Auth의 SMTP 설정에 발신 주소와 자격증명을 입력한다. 삼육대 학생 메일 도메인은 학교의 최신 안내와 대조한다. 테스트 이메일 도메인을 운영 프로젝트에 추가하지 않는다.
6. 최초 운영자는 전용 프로젝트에서 본인이 가입·인증한 계정의 UUID를 확인한 다음 SQL Editor에서 `insert into public.user_roles(user_id,role) values ('<확인한 사용자 UUID>','admin') on conflict do nothing;`을 실행한다. 이후 /admin에서 학생 상태, 허용 도메인, 교내 장소, 가격 근거 등을 관리한다.
7. 두 스마트폰에서 같은 HTTPS 주소를 열고 각자 학교 이메일로 가입한다. 운영 프로젝트는 결제 전까지 확인할 수 있다. 실결제·정산을 시작하려면 PG 계약, 중개·환불 및 정산 절차, 개인정보 보유기간과 약관, 고객지원 연락처, 결제 Provider와 서명 검증을 완성해야 한다. 학내 시연 거래는 모의 전용 환경에서 진행한다.

## 외부 연동

### 스마트폰 시연에서 확인할 화면

- **마이 → 책사이 앱 설치**에서 설치 버튼이나 기기별 홈 화면 추가 안내를 확인한다. 설치 후 홈 화면의 책사이 아이콘으로 다시 연다.
- **교재 등록 → 바코드 스캔**에서 카메라를 허용하고 뒷표지의 ISBN 바코드를 가로로 비춘다. **바코드 사진 선택**으로 저장한 사진도 읽을 수 있다. 인식은 기기 안에서 처리하며 조회에는 ISBN만 사용한다. 등록용 교재 상태 사진은 별도로 선택한다.
- 온라인에서 웹앱을 한 번 연 뒤 연결을 끊고 페이지를 새로고침한다. 연결 복구 후 **다시 시도**를 누르면 원래 주소를 연다.

### 두 스마트폰으로 모의 거래하기

운영과 분리한 책사이 시연용 Supabase 프로젝트와 전용 HTTPS 주소를 사용한다. 시연 프로젝트에서만 SQL Editor로 `update public.trade_settings set mock_enabled=true where singleton;`을 실행한다. 한 학생이 매물을 등록하면 관리자가 `/admin`에서 이용 권한이 있는 가격 근거를 검토해 가격을 확정한다. 다른 학생은 같은 학교 계정으로 그 매물을 찾아 신청한다. 각자 로그인한 스마트폰에서 거래 상세를 열고 승인·일정 합의·모의 결제·양측 인계와 반납 순서로 시연한다. 관리자 계정에서 모의 정산까지 확인한 뒤 `mock_enabled=false`로 복원한다. 로컬 전용 가상 계정과 개발 시간 조작 도구는 이 프로젝트로 옮기지 않는다.

학교 이메일 가입 확인 템플릿은 `supabase/templates/confirmation.html`에 있다. 호스팅한 프로젝트에서는 Supabase **Authentication → Email Templates → Confirm signup**에 이 템플릿을 적용한다. Site URL은 사용자가 실제로 접속하는 HTTPS 원점 및 NEXT_PUBLIC_SITE_URL과 일치시킨다. 로컬 시연과 가입에도 `127.0.0.1` 주소를 사용한다. [Supabase 이메일 템플릿 문서](https://supabase.com/docs/guides/auth/auth-email-templates)

- 서지 검색은 기존 DB를 먼저 사용한다. 국립중앙도서관 서지정보 Open API 사용 신청 후 승인 키를 서버에 NL_ISBN_API_KEY로 설정한다. 중고가격 표본은 별도의 사용권과 출처가 필요하다. 관리자가 출처·거래가/호가를 입력할 수 있다.
- Vercel Cron이 매일 00:00 UTC(한국 09:00) 반납 리마인더를 생성한다. 스케줄 실행 권한과 중복 방지를 확인한다. 동의 기반 웹 푸시를 쓸 경우 로컬에서 VAPID 키 쌍을 생성해 공개 키만 NEXT_PUBLIC_VAPID_PUBLIC_KEY에, 개인 키와 발신자 연락처는 VAPID_PRIVATE_KEY 및 VAPID_SUBJECT에 입력한다. 알림함은 웹 푸시 없이도 사용할 수 있다.
- 시연용 DB의 데이터·키·비밀번호·세션·결제 응답은 Git에 추가하지 않는다. Actions는 매번 러너 내부에 새 테스트 스택을 생성한다. 배포·테스트 도구에는 책사이 저장소와 책사이 프로젝트 권한만 제공한다.

## 검증과 인계

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

전체 실서비스 경로 테스트는 시연 스택을 먼저 준비한 다음 PowerShell에서 `$env:BOOKSAI_LIVE_E2E='1'`을 지정하고 `node --env-file=.env.local node_modules/@playwright/test/cli.js test`를 실행한다. 외부 계정이 필요 없는 DB 테스트는 PGlite에서 실제 마이그레이션과 RLS를 실행한다. 최신 실행 결과와 미검증 범위는 DEVELOPMENT_LOG.md와 IMPLEMENTATION_STATUS.md에 기록한다. GitHub Actions의 **BookSai integration**에서 워크플로를 수동 재실행할 수 있다. 성공 시 합성 데이터 화면을 artifacts에서 내려받는다.

공식 문서: [Supabase 로컬 개발](https://supabase.com/docs/guides/local-development), [마이그레이션 배포](https://supabase.com/docs/guides/deployment/database-migrations), [Vercel Git 통합](https://vercel.com/docs/deployments/git), [Cron 관리](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

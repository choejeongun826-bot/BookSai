# BookSai
대학생 교재 대여 플랫폼 책사이. 같은 학교 학생이 ISBN과 판본으로 교재를 찾고, 교내 인계부터 반납 또는 합의 인수까지 한 거래에서 관리합니다.

## 실행

Node.js 24, pnpm 11.25.0, Supabase CLI v2, Docker 호환 런타임이 필요합니다. 책사이 저장소에서 다음 명령을 실행하세요.

```sh
pnpm install --frozen-lockfile
supabase start
node scripts/local-env.mjs
node --env-file=.env.local scripts/seed-demo.mjs
pnpm dev --hostname 127.0.0.1
```

브라우저에서 http://127.0.0.1:3000 을 여세요. 로컬 데모의 교재 소유자와 대여자 이메일은 `owner@booksai.test`, `borrower@booksai.test`입니다. 비밀번호는 시드 실행 시 로컬의 `.env.test.local`에 생성됩니다.

## 서비스

- **교재** — 학교 이메일 인증, ISBN 조회·바코드 스캔, 상태 사진, 동일 판본 가격 표본, 검색·찜·대여 신청
- **거래** — 일정 제안과 양측 합의, 실시간 채팅, 모의 결제·환불, 인계·반납 확인, 합의 인수, 정산 및 이의 처리
- **운영** — 관리자 권한, 가격 검토, 학교별 광고와 통계, 반납 알림, 웹 푸시 동의, PWA

실결제 및 실제 정산은 계약 전 비활성 상태입니다. 로컬 결제는 모의 Provider를 사용합니다.

## 검증과 인계

`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`로 정적 검사와 PostgreSQL 테스트를 실행하세요. 전체 브라우저 시나리오는 로컬 Supabase와 시드가 필요합니다.

- [로컬 시연·외부 계정 설정·Vercel 배포](docs/RUNBOOK.md)
- [단계별 구현 현황과 남은 작업](IMPLEMENTATION_STATUS.md)
- [실행한 검사·오류·수정 이력](DEVELOPMENT_LOG.md)
- [24개 필수 시나리오와 검증 방법](docs/VERIFICATION.md)
- [발표용 화면 7장](docs/screens/README.md)
- [서비스 정책과 개발 원칙](CLAUDE.md)

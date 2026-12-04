# 책사이 시연 화면

## 학생 로그인 후 시작하는 웹 시연

캠퍼스 홈, 교재 등록·상세, 대여 신청, 거래 상세, 반납 확인을 브라우저로 보여줄 수 있다. 테스트용 학생이 로그인해 각 화면을 열었을 때의 HTML과 교재 표지를 저장한다. 상단의 **학생 시연 · 읽기 전용** 메뉴로 장면을 이동한다.

GitHub Actions의 성공한 **BookSai integration** 실행에서 `booksai-student-tour`를 내려받아 저장소의 `.tmp/student-tour`에 압축을 푼다. 저장소 루트에서 `node scripts/student-tour.mjs`를 실행한 뒤 [이 PC의 학생 시연 홈](http://127.0.0.1:3021/)을 연다. 직접 대여를 신청하고 거래 상태를 바꾸는 시연은 [로컬 Supabase 실행 절차](../RUNBOOK.md)를 사용한다.

아래 7장은 독립 브라우저로 회원 간 거래를 검증하면서 촬영했다. 교재·학생 정보는 시연용 데이터이며 결제와 정산은 모의로 처리했다. 교재 등록 화면은 바코드 사진 조회가 추가된 버전에서 갱신했다. [거래 시연 실행](https://github.com/choejeongun826-bot/BookSai/actions/runs/47236553493) · [교재 등록 화면을 갱신한 실행](https://github.com/choejeongun826-bot/BookSai/actions/runs/47286965729)

| 화면 | 계정과 장면 |
|---|---|
| [캠퍼스 홈](campus-home.png) | 학교 인증을 마친 학생이 볼 수 있는 교재 목록 |
| [교재 등록](listing-form.png) | 소유자가 판본·사진·인계 조건을 입력한 상태 |
| [교재 상세](listing-detail.png) | 대여자가 모바일에서 확인한 책 상태와 총액 |
| [대여 신청](rental-request.png) | 선택한 교재의 일정·장소와 예상 모의 결제금액 |
| [거래 상세](trade-detail.png) | 예약된 거래의 인계 일정과 채팅 |
| [반납 처리](return.png) | 대여자의 반납 확인 후 소유자의 수령 확인을 기다리는 거래 |
| [운영 대시보드](admin-dashboard.png) | 모의 거래와 실제 거래 지표를 구분하는 관리자 화면 |

[로그인 전 모바일 홈](home-mobile.png) · [로그인 전 PC 홈](home-desktop.png)

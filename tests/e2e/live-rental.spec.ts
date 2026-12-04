import { test, expect } from '@playwright/test';
import { apiAs, capture, fillListing, freshISBN, live, localDate, login, press } from './live-helpers';
test.skip(!live,'BOOKSAI_LIVE_E2E=1과 로컬 테스트 스택 필요');
test('학생별 브라우저에서 등록·신청·조율·모의 결제·반납·정산한다',async({browser,baseURL})=>{
  test.setTimeout(240000);
  const owner=await login(browser,baseURL!,'owner');
  const borrower=await login(browser,baseURL!,'borrower',390);
  const admin=await login(browser,baseURL!,'admin');
  try {
    const adminApi=await apiAs('admin'), readerApi=await apiAs('borrower');
    const code=freshISBN();
    await fillListing(owner,code);
    await owner.locator('select[name=location_id]').selectOption({label:'중앙도서관 앞'});
    await press(owner,'다른 인계 일정 추가');
    await owner.locator('select[name=alternative_location]').selectOption({label:'정문'});
    await owner.locator('input[name=alternative_at]').fill(localDate(2)+'T09:20');
    await capture(owner,'listing-form');await press(owner,'교재 등록하기');
    await expect(owner).toHaveURL(/\/books\/[\da-f-]{36}$/);
    const listingUrl=new URL(owner.url()).pathname;
    await expect(owner.getByText('가격 검토 중',{exact:true})).toBeVisible();
    const book=await adminApi.db.from('books').select('id').eq('isbn',code).single();
    expect(book.error).toBeNull();
    const review=await adminApi.db.rpc('admin_manage',{p_kind:'price',p_data:{book:book.data!.id,price:30000},p_reason:'테스트용 수동 가격 근거'});
    expect(review.error).toBeNull();
    await borrower.goto('/books?q='+code);
    await expect(borrower.getByRole('link',{name:/캠퍼스 생물학 실습/})).toHaveCount(1);
    await borrower.getByRole('link',{name:/캠퍼스 생물학 실습/}).click();
    await expect(borrower.getByText('최종 금액 15,900원',{exact:true})).toBeVisible();
    await capture(borrower,'listing-detail');await press(borrower,'찜하기');
    await expect(borrower.getByRole('button',{name:'찜 해제'})).toBeVisible();
    await borrower.getByRole('link',{name:'대여 신청',exact:true}).click();
    await borrower.getByRole('radio',{name:/정문/}).check();
    await capture(borrower,'rental-request');await press(borrower,'이 일정으로 대여 신청');
    await expect(borrower).toHaveURL(/\/trades\/[\da-f-]{36}$/);
    const trade=new URL(borrower.url()).pathname, id=trade.split('/').at(-1)!;
    const chosen=await readerApi.db.from('appointment_proposals').select('location,scheduled_at').eq('transaction_id',id).eq('version',1).single();
    expect(chosen.error).toBeNull();expect(chosen.data?.location).toBe('정문');
    expect(Date.parse(chosen.data!.scheduled_at)).toBe(Date.parse(localDate(2)+'T09:20:00+09:00'));
    const extraApi=await apiAs('extra'), outsiderApi=await apiAs('outsider');
    const [hiddenTrade,hiddenChat,hiddenListing,privileged]=await Promise.all([
      extraApi.db.from('rental_transactions').select('id').eq('id',id),
      extraApi.db.from('chat_rooms').select('transaction_id').eq('transaction_id',id),
      outsiderApi.db.from('catalog').select('id').eq('id',listingUrl.split('/').at(-1)!),
      readerApi.db.rpc('is_admin')
    ]);
    for(const result of [hiddenTrade,hiddenChat,hiddenListing]) {expect(result.error).toBeNull();expect(result.data).toEqual([]);}
    expect(privileged.data).toBe(false);
    await owner.goto(trade);await press(owner,'대여 신청 승인');
    await owner.getByText('다른 일정 제안',{exact:true}).click();
    await owner.locator('input[name=time]').fill(localDate(2)+'T10:15');
    await owner.locator('input[name=location]').fill('학생회관 입구');await press(owner,'일정 제안 보내기');
    await expect(owner.getByText(/학생회관 입구/).first()).toBeVisible();
    const stale=await readerApi.db.rpc('trade_schedule',{p_trade:id,p_action:'accept',p_version:1});
    expect(stale.error?.message).toContain('최신 일정');
    await borrower.reload();await press(borrower,'이 일정에 동의');
    await borrower.getByLabel('모의 결제 결과').selectOption('failed');await press(borrower,'모의 결제 실행');
    await expect(borrower.getByText(/대여 · .* · 실패/)).toBeVisible();
    await expect(borrower.getByText('결제 대기',{exact:true})).toBeVisible();
    await borrower.getByLabel('모의 결제 결과').selectOption('success');await press(borrower,'모의 결제 실행');
    await expect(borrower.getByText('인계 예정',{exact:true})).toBeVisible();
    await borrower.locator('summary').filter({hasText:'거래 채팅'}).click();
    await borrower.getByLabel('메시지',{exact:true}).fill('학생회관 입구에서 만나요.');await press(borrower,'보내기');
    await owner.locator('summary').filter({hasText:'거래 채팅'}).click();
    await expect(owner.getByText('학생회관 입구에서 만나요.',{exact:true})).toBeVisible({timeout:25000});
    await owner.reload();await capture(owner,'trade-detail');await press(owner,'교재 전달 확인');
    await expect(owner.getByText('상대방 인계 확인 대기',{exact:true})).toBeVisible();
    await borrower.reload();await press(borrower,'교재 수령 확인');await expect(borrower.getByText('대여 중',{exact:true})).toBeVisible();
    await owner.reload();await owner.getByText('반납 일정 제안',{exact:true}).click();
    await owner.locator('input[name=time]').fill(localDate(6)+'T10:15');await owner.locator('input[name=location]').fill('학생회관 입구');
    await press(owner,'일정 제안 보내기');await expect(owner.getByRole('heading',{name:'반납 일정',exact:true})).toBeVisible();
    await borrower.reload();await press(borrower,'이 일정에 동의');await press(borrower,'교재 반납 확인');
    await expect(borrower.getByText('반납 예정',{exact:true})).toBeVisible();
    await owner.reload();await capture(owner,'return');await press(owner,'반납 수령 확인');
    await expect(owner.getByText('정산 대기',{exact:true})).toBeVisible();
    await admin.goto(trade);await press(admin,'모의 정산 완료');await expect(admin.getByText('거래 완료',{exact:true})).toBeVisible();
    const fresh=await login(browser,baseURL!,'borrower',390);
    try {await fresh.goto(trade);await expect(fresh.getByText('거래 완료',{exact:true})).toBeVisible();await fresh.goto('/admin');await expect(fresh.getByRole('heading',{name:'페이지를 찾을 수 없어요'})).toBeVisible();}finally{await fresh.context().close();}
    await admin.goto('/admin');await expect(admin.getByRole('heading',{name:'운영 관리'})).toBeVisible();
    await capture(admin,'admin-dashboard');await owner.goto('/');await capture(owner,'campus-home');
  } finally {await Promise.allSettled([owner,borrower,admin].map(p=>p.context().close()));}
});

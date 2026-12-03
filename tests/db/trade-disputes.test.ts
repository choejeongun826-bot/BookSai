import {test,expect} from "vitest";
import {tradeFixture,state} from "./trade-fixture";
async function noShow(f:Awaited<ReturnType<typeof tradeFixture>>,id:string){
 const {db}=f;
 await db.exec("reset role");
 await db.query("update appointment_proposals set scheduled_at=now()-interval '7 minutes' where transaction_id=$1 and version=1",[id]);
 await f.login(f.borrower);
 return (await db.query<{id:string}>("select file_report($1,'handover_no_show','현장 도착 및 채팅 기록') id",[id])).rows[0].id;
}
test("서버 7분 경계, 관리자 판단, 전액 환불·경고와 할인 재대여",async()=>{
 const f=await tradeFixture("007_disputes.sql");const {db}=f;
 try{
  const id=await f.reserve();
  await db.exec("reset role");await db.query("update appointment_proposals set scheduled_at=now()-interval '6 minutes' where transaction_id=$1",[id]);
  await f.login(f.borrower);await expect(db.query("select file_report($1,'handover_no_show','지각 신고')",[id])).rejects.toThrow("7분");
  const report=await noShow(f,id);expect(await state(db,id)).toBe("DISPUTED");
  await expect(db.query("select decide_report($1,'owner_no_show','결정')",[report])).rejects.toThrow();
  expect((await db.query("select * from refunds")).rows).toHaveLength(0);
  await f.login(f.admin);await db.query("select decide_report($1,'owner_no_show','두 학생의 기록 확인')",[report]);
  expect((await db.query("select amount from refunds where transaction_id=$1",[id])).rows).toEqual([{amount:15900}]);
  expect((await db.query("select user_id from penalties where transaction_id=$1",[id])).rows).toEqual([{user_id:f.owner}]);
  await f.login(f.owner);await db.query("select appeal_report($1,'일정 착오를 설명합니다.')",[report]);
  await f.login(f.admin);await db.query("select reply_appeal(id,'기록을 확인했습니다.') from appeals where report_id=$1",[report]);
  await f.login(f.owner);
  await db.query("select rerental_offer($1,'offer',now()+interval '2 days','정문')",[id]);
  await f.login(f.borrower);const retry=(await db.query<{id:string}>("select rerental_offer($1,'accept') id",[id])).rows[0].id;
  await f.pay(retry);expect((await db.query("select amount from payments where transaction_id=$1 and status='success'",[retry])).rows).toEqual([{amount:12900}]);
  const second=await noShow(f,retry);await f.login(f.admin);await db.query("select decide_report($1,'owner_no_show','반복된 노쇼 확인')",[second]);
  await db.exec("reset role");
  await expect(db.query(`insert into book_listings(owner_id,university_id,book_id,location,available_at,return_due,reference_price,rental_price)
    select owner_id,university_id,book_id,location,available_at,return_due,reference_price,rental_price from book_listings where id=$1`,[f.listing])).rejects.toThrow("2회");
 }finally{await db.close();}
});
test("대여자 노쇼 판정 시 보상 20%, 수수료 및 모의 운영원가 정책에 따른 환불",async()=>{
 const f=await tradeFixture("007_disputes.sql");const {db}=f;
 try{
  const id=await f.reserve(), report=await noShow(f,id);
  await db.exec("reset role; update trade_settings set refund_operating_fee=false");
  await f.login(f.admin);await db.query("select decide_report($1,'borrower_no_show','대여자 귀책 확인')",[report]);
  expect((await db.query("select amount,rental_amount,platform_amount,operating_amount from refunds where transaction_id=$1",[id])).rows)
  .toEqual([{amount:12500,rental_amount:12000,platform_amount:500,operating_amount:0}]);
  expect((await db.query("select amount from settlements where transaction_id=$1",[id])).rows).toEqual([{amount:3000}]);
  await db.query("select settle_mock_trade($1)",[id]);
 }finally{await db.close();}
});
test("분쟁 중 정산을 보류하고 관리자 검토 후 재개한다",async()=>{
 const f=await tradeFixture("007_disputes.sql");const {db}=f;
 try{
  const id=await f.renting();
  await db.query("select trade_schedule($1,'propose',1,now()+interval '20 days','도서관')",[id]);await f.login(f.borrower);
  await db.query("select trade_schedule($1,'accept',2)",[id]);await db.query("select confirm_trade($1,'return',2)",[id]);
  await f.login(f.owner);await db.query("select confirm_trade($1,'return',2)",[id]);
  const r=(await db.query<{id:string}>("select file_report($1,'damage','상태 사진에 파손이 있습니다.') id",[id])).rows[0].id;
  await f.login(f.admin);await expect(db.query("select settle_mock_trade($1)",[id])).rejects.toThrow();
  await db.query("select decide_report($1,'resume','양측 조정 완료')",[r]);await db.query("select settle_mock_trade($1)",[id]);expect(await state(db,id)).toBe("COMPLETED");
 }finally{await db.close();}
});

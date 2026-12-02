import { test,expect } from "vitest";
import { tradeFixture,state } from "./trade-fixture";
test("서버 금액, 실패·취소, 중복 처리, 이중 예약과 합의 취소",async()=>{
 const f=await tradeFixture("006_payments.sql");const {db}=f;
 try{
  const id=await f.request(),second=await f.request(f.other);await f.agree(id);await f.agree(second);
  await f.login(f.borrower);await f.pay(id,"failed");await f.pay(id,"cancelled");expect(await state(db,id)).toBe("PAYMENT_PENDING");
  const key=crypto.randomUUID(),receipt=await f.pay(id,"success","rental",key);
  expect(await f.pay(id,"success","rental",key)).toBe(receipt);
  expect((await db.query("select amount from payments where id=$1",[receipt])).rows).toEqual([{amount:15900}]);
  await f.login(f.other);await expect(f.pay(second)).rejects.toThrow();
  await f.login(f.owner);await db.query("select consent_cancel($1)",[id]);expect(await state(db,id)).toBe("RESERVED");
  await f.login(f.borrower);await db.query("select consent_cancel($1)",[id]);expect(await state(db,id)).toBe("REFUNDED");
  expect((await db.query("select amount from refunds where transaction_id=$1",[id])).rows).toEqual([{amount:15900}]);
 }finally{await db.close();}
});
test("양측 인계·반납 뒤에만 정상 정산하고 다음 일정으로 갱신한다",async()=>{
 const f=await tradeFixture("006_payments.sql");const {db}=f;
 try{
  const id=await f.reserve();await db.query("select confirm_trade($1,'handover',1)",[id]);expect(await state(db,id)).toBe("HANDOVER_PENDING");
  await f.login(f.owner);await db.query("select confirm_trade($1,'handover',1)",[id]);expect(await state(db,id)).toBe("RENTING");
  await db.query("select trade_schedule($1,'propose',1,now()+interval '60 days','도서관')",[id]);
  await f.login(f.borrower);await db.query("select trade_schedule($1,'accept',2)",[id]);
  await db.query("select confirm_trade($1,'return',2)",[id]);expect(await state(db,id)).toBe("RETURN_PENDING");
  await f.login(f.owner);await db.query("select confirm_trade($1,'return',2)",[id]);expect(await state(db,id)).toBe("SETTLEMENT_PENDING");
  await expect(db.query("select settle_mock_trade($1)",[id])).rejects.toThrow();
  await f.login(f.admin);await db.query("select settle_mock_trade($1)",[id]);expect(await state(db,id)).toBe("COMPLETED");
  expect((await db.query("select status,amount from settlements where transaction_id=$1",[id])).rows).toEqual([{status:"paid",amount:15000}]);
  await f.login(f.owner);await db.query("select relist_returned_book($1,now()+interval '10 days',current_date+130,'정문')",[id]);
  expect((await db.query("select location from book_listings where id=$1",[f.listing])).rows).toEqual([{location:"정문"}]);
 }finally{await db.close();}
});
test("합의 인수 결제 실패는 반납 기한을 유지하고 성공 때 한 번만 소유권을 이전한다",async()=>{
 const f=await tradeFixture("006_payments.sql");const {db}=f;
 try{
  const id=await f.renting();await f.login(f.borrower);
  const due=(await db.query("select return_due from rental_transactions where id=$1",[id])).rows;
  await db.query("select trade_buyout($1,'request',8100,'현 상태로 인수')",[id]);await f.login(f.owner);
  await db.query("select trade_buyout($1,'approve')",[id]);await f.login(f.borrower);
  await f.pay(id,"failed","buyout");expect(await state(db,id)).toBe("BUYOUT_APPROVED");
  expect((await db.query("select return_due from rental_transactions where id=$1",[id])).rows).toEqual(due);
  const key=crypto.randomUUID();await f.pay(id,"success","buyout",key);await f.pay(id,"success","buyout",key);
  expect((await db.query("select to_user from ownership_history where transaction_id=$1",[id])).rows).toEqual([{to_user:f.borrower}]);
  expect((await db.query("select amount from settlements where transaction_id=$1",[id])).rows).toEqual([{amount:23100}]);
 }finally{await db.close();}
});

import { expect,test } from "vitest";
import { tradeFixture,state } from "./trade-fixture";
test("앞선 예약이 취소된 뒤에도 이전 신청으로 결제할 수 없고 새 신청이 필요하다",async()=>{
 const f=await tradeFixture("01006_trade_retries.sql"),{db}=f;
 try{
   const old=await f.request(f.other);await f.agree(old);
   const winner=await f.reserve();await db.query("select consent_cancel($1)",[winner]);await f.login(f.owner);await db.query("select consent_cancel($1)",[winner]);
   await f.login(f.other);await expect(f.pay(old)).rejects.toThrow("다시 신청");
   const fresh=await f.request(f.other);expect(fresh).not.toBe(old);expect(await state(db,old)).toBe("CANCELLED");
   expect(await state(db,fresh)).toBe("REQUESTED");
 } finally {await db.close();}
});
test("결제 기한 만료와 제3자 인계를 차단하며 양측 확인 재전송은 한 번만 기록한다",async()=>{
 const f=await tradeFixture("01006_trade_retries.sql"),{db}=f;
 try{
  const id=await f.request();await f.agree(id);await db.exec("reset role");
  await db.query("update rental_transactions set payment_until=now()-interval '1 second' where id=$1",[id]);
  await f.login(f.borrower);await expect(f.pay(id)).rejects.toThrow("만료");expect(await state(db,id)).toBe("PAYMENT_PENDING");
  await db.query("select trade_schedule($1,'propose',1,now()+interval '2 days','정문')",[id]);
  await f.login(f.owner);await db.query("select trade_schedule($1,'accept',2)",[id]);
  await f.login(f.borrower);await f.pay(id);await db.query("select confirm_trade($1,'handover',2)",[id]);
  await f.login(f.other);await expect(db.query("select confirm_trade($1,'handover',2)",[id])).rejects.toThrow();
  await f.login(f.owner);await db.query("select confirm_trade($1,'handover',2)",[id]);await db.query("select confirm_trade($1,'handover',2)",[id]);
  expect(await state(db,id)).toBe("RENTING");expect((await db.query("select user_id from handover_confirmations where transaction_id=$1",[id])).rows).toHaveLength(2);
 }finally{await db.close();}
});

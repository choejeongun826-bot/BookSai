import { test,expect } from "vitest";
import { tradeFixture,state } from "./trade-fixture";
test("신청·승인, 최신 일정 합의, 참여자 채팅과 읽음 기록",async()=>{
 const f=await tradeFixture("005_trades.sql"); const {db}=f;
 try{
  const id=await f.request();expect(await f.request()).toBe(id);
  await db.query("select send_trade_message($1,'도서관 입구에서 만나요')",[id]);
  await f.login(f.other);
  expect(await state(db,id)).toBeUndefined();
  expect((await db.query("select body from chat_messages where transaction_id=$1",[id])).rows).toHaveLength(0);
  await f.login(f.owner);
  expect((await db.query("select body from chat_messages where transaction_id=$1",[id])).rows).toEqual([{body:"도서관 입구에서 만나요"}]);
  await db.query("select read_trade_chat($1)",[id]);
  await db.query("select trade_schedule($1,'approve',1)",[id]);
  await db.query("select trade_schedule($1,'propose',1,now()+interval '2 days','정문')",[id]);
  await f.login(f.borrower);
  await expect(db.query("select trade_schedule($1,'accept',1)",[id])).rejects.toThrow("최신 일정");
  await db.query("select trade_schedule($1,'accept',2)",[id]);
  expect(await state(db,id)).toBe("PAYMENT_PENDING");
 } finally {await db.close();}
});

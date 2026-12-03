import { test,expect } from "vitest";
import { tradeFixture,state } from "./trade-fixture";
test("연체 후 반납 일정을 재조율해도 최초 반납 기한을 보존한다",async()=>{
 const f=await tradeFixture("01005_trade_recovery.sql");const {db}=f;
 try{
  const id=await f.renting();await db.exec("reset role");
  await db.query("update rental_transactions set return_due=current_date-1 where id=$1",[id]);const original=(await db.query("select return_due from rental_transactions where id=$1",[id])).rows;
  await f.login(f.owner);await db.query("select trade_schedule($1,'propose',1,now()+interval '1 day','정문')",[id]);
  await f.login(f.borrower);await db.query("select trade_schedule($1,'accept',2)",[id]);
  expect(await state(db,id)).toBe("RETURN_PENDING");
  expect((await db.query("select return_due from rental_transactions where id=$1",[id])).rows).toEqual(original);
 }finally{await db.close();}
});

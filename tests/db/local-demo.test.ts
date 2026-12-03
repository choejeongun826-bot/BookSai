import {readFile} from "node:fs/promises";
import {test,expect} from "vitest";
import {openTestDatabase,asStudent} from "./harness";
test("개발 관리자 도구가 가상 계정의 실제 거래 RPC를 실행하고 일반 사용자를 차단한다",async()=>{
 const db=await openTestDatabase(),owner=crypto.randomUUID(),borrower=crypto.randomUUID(),staff=crypto.randomUUID();
 const trade=(n:number)=>"30000000-0000-4000-8000-"+String(n).padStart(12,"0");
 try{
  expect((await db.query("select to_regprocedure('run_local_scenario(uuid,text)') as fn")).rows).toEqual([{fn:null}]);
  await db.exec(await readFile("supabase/seed.sql","utf8"));await db.exec(await readFile("supabase/local_demo_tools.sql","utf8"));
  await db.exec("select prepare_local_demo()");
  for(const [id,email] of [[owner,"owner@booksai.test"],[borrower,"borrower@booksai.test"],[staff,"admin@booksai.test"]]){
   await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data) values($1,$2,now(),$3,$4)",[id,email,{terms:true},{booksai_fixture:"1"}]);
  }
  await db.exec("select load_local_books()");
  const run=(n:number,action:string)=>db.query("select run_local_scenario($1,$2)",[trade(n),action]);
  await asStudent(db,borrower);await expect(run(35,"no_show")).rejects.toThrow();
  await asStudent(db,staff);await run(34,"pay_fail");await run(34,"pay_ok");await run(34,"handover");await run(34,"return");await run(34,"settle");
  await run(35,"no_show");await run(36,"d1");await run(36,"buyout");await run(36,"settle");
  const {rows}=await db.query("select outcome,status from rental_transactions where id in ($1,$2,$3) order by id",[trade(34),trade(35),trade(36)]);
  expect(rows).toEqual([{outcome:"returned",status:"COMPLETED"},{outcome:"borrower_no_show",status:"SETTLEMENT_PENDING"},{outcome:"bought_out",status:"COMPLETED"}]);
  expect((await db.query("select auth.uid() as actor")).rows).toEqual([{actor:staff}]);
 } finally{await db.close();}
});

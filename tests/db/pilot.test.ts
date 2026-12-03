import {readFile} from "node:fs/promises";
import {test,expect} from "vitest";
import {openTestDatabase,asStudent} from "./harness";
test("완료된 거래의 재이용 의향과 단가를 제시한 광고주 의향을 중복 없이 집계한다",async()=>{
 const db=await openTestDatabase(),owner=crypto.randomUUID(),borrower=crypto.randomUUID(),staff=crypto.randomUUID();
 const trade="30000000-0000-4000-8000-000000000036";
 try{
  for(const path of ["supabase/seed.sql","supabase/local_demo_tools.sql"])await db.exec(await readFile(path,"utf8"));
  await db.exec("select prepare_local_demo()");
  for(const [id,email] of [[owner,"owner@booksai.test"],[borrower,"borrower@booksai.test"],[staff,"admin@booksai.test"]])
   await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data) values($1,$2,now(),$3,$4)",[id,email,{terms:true},{booksai_fixture:"1"}]);
  await db.exec("select load_local_books()");
  await asStudent(db,borrower);await expect(db.query("select survey_reuse($1,true)",[trade])).rejects.toThrow();
  await asStudent(db,staff);await db.query("select run_local_scenario($1,'return')",[trade]);
  await asStudent(db,borrower);await db.query("select survey_reuse($1,false)",[trade]);await db.query("select survey_reuse($1,true)",[trade]);
  await asStudent(db,staff);await db.exec("select record_ad_interest('가상 업체','00000000-0000-4000-8000-000000000001',100000,30,true,current_date,'예시 인터뷰')");
  const stats=await db.query<{data:{survey:{mock:boolean;responses:number;positive:number}[];advertisers:number}}>("select pilot_feedback() as data");
  expect(stats.rows[0].data.survey).toEqual([{mock:false,responses:0,positive:0},{mock:true,responses:1,positive:1}]);
  expect(stats.rows[0].data.advertisers).toBe(1);
 }finally{await db.close();}
});

import {readFile} from "node:fs/promises";
import {test,expect} from "vitest";
import {openTestDatabase,asStudent} from "./harness";
test("로컬 교재 36권을 재실행해도 늘리지 않고 양쪽에 반납일별 알림을 한 번씩 전달한다",async()=>{
 const db=await openTestDatabase(), owner=crypto.randomUUID(),borrower=crypto.randomUUID(),admin=crypto.randomUUID(),other=crypto.randomUUID();
 const trade="30000000-0000-4000-8000-000000000036";
 try{
  await db.exec(await readFile("supabase/seed.sql","utf8"));await db.exec("select prepare_local_demo()");
  for(const [id,email] of [[owner,"owner@booksai.test"],[borrower,"borrower@booksai.test"],[admin,"admin@booksai.test"],[other,"outsider@other-booksai.test"]])
   await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data) values($1,$2,now(),$3,$4)",[id,email,{terms:true},{booksai_fixture:"1"}]);
  await db.exec("select load_local_books(); select load_local_books()");
  expect((await db.query("select count(*)::int as n from book_listings")).rows).toEqual([{n:36}]);
  expect((await db.query("select count(*)::int as n from rental_transactions")).rows).toEqual([{n:4}]);
  await asStudent(db,owner);
  await expect(db.query("select generate_reminders()")).rejects.toThrow();
  await db.query("select configure_push($1,$2,$3)",["https://fcm.googleapis.com/send/test","a".repeat(22),"b".repeat(87)]);
  await db.exec("reset role; set role service_role");
  expect((await db.query("select generate_reminders() as n")).rows).toEqual([{n:2}]);
  expect((await db.query("select generate_reminders() as n")).rows).toEqual([{n:0}]);
  expect((await db.query("select * from claim_push_batch()")).rows).toHaveLength(1);
  expect((await db.query("select * from claim_push_batch()")).rows).toHaveLength(0);
  for(const day of [1,0]){
   await db.exec("reset role");
   await db.query("update rental_transactions set return_due=(now() at time zone 'Asia/Seoul')::date+$1::int where id=$2",[day,trade]);
   expect((await db.query("select generate_reminders() as n")).rows).toEqual([{n:2}]);
  }
  await asStudent(db,borrower);
  expect((await db.query("select id from notifications where category='return_due'")).rows).toHaveLength(3);
  await db.exec("select read_notification(null)");
  expect((await db.query("select id from notifications where read_at is null")).rows).toHaveLength(0);
  await asStudent(db,owner);
  expect((await db.query("select id from notifications where category='return_due' and read_at is null")).rows).toHaveLength(3);
  await asStudent(db,other);expect((await db.query("select id from notifications")).rows).toHaveLength(0);
 }finally{await db.close();}
});

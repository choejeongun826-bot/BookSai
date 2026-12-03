import {test,expect} from "vitest";
import {openTestDatabase,asStudent} from "./harness";
test("권한 있는 관리자만 캠퍼스 광고를 저장하고 실제 노출과 클릭을 중복 없이 집계한다",async()=>{
 const db=await openTestDatabase("0082_metrics.sql");
 const admin=crypto.randomUUID(),student=crypto.randomUUID(), outsider=crypto.randomUUID();
 const campus="00000000-0000-4000-8000-000000000001";
 try{
  for(const [id,email] of [[admin,"staff@syuin.ac.kr"],[student,"viewer@syuin.ac.kr"],[outsider,"other@example.test"]])
   await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)",[id,email,{terms:true}]);
  await db.query("insert into user_roles(user_id,role) values($1,'admin')",[admin]);
  await asStudent(db,student);
  await expect(db.query("select admin_dashboard()")).rejects.toThrow();
  await expect(db.query("select admin_manage('restrict',$1,'테스트')",[{member:admin}])).rejects.toThrow();
  await asStudent(db,admin);
  const ad={advertiser:"캠퍼스 예시",school:campus,title:"도서관 제휴",image:"demo.png",url:"https://example.org",placement:"home",start:"2020-01-01",end:"2099-01-01",fee:10000,active:true};
  const saved=await db.query<{id:string}>("select admin_save_ad($1,'시험 광고 승인') as id",[ad]);
  const id=saved.rows[0].id;
  await asStudent(db,outsider);
  expect((await db.query("select * from active_campus_ads('home')")).rows).toHaveLength(0);
  await asStudent(db,student);
  expect((await db.query("select * from active_campus_ads('home')")).rows).toHaveLength(1);
  await db.query("select count_ad_event($1,'click')",[id]);await db.query("select count_ad_event($1,'click')",[id]);
  await asStudent(db,admin);
  const stats=await db.query<{impressions:number;clicks:number;reach:number}>("select * from admin_ad_stats()");
  expect(Number(stats.rows[0].impressions)).toBe(1);expect(Number(stats.rows[0].clicks)).toBe(1);expect(Number(stats.rows[0].reach)).toBe(1);
  await db.query("select admin_manage('pricing_settings',$1,'모의 원가 변경')",[{operating_fee:250,payment_minutes:15}]);
  expect((await db.query("select operating_fee,refund_operating_fee from trade_settings")).rows).toEqual([{operating_fee:250,refund_operating_fee:false}]);
  expect((await db.query("select reason from admin_audit_logs where action='trade_settings UPDATE'")).rows).toEqual([{reason:"모의 원가 변경"}]);
  const dash=await db.query<{metrics:{advertising:number;trades:unknown[]}}>("select admin_dashboard() as metrics");
  expect(dash.rows[0].metrics.advertising).toBe(10000);expect(dash.rows[0].metrics.trades).toHaveLength(2);
 } finally{await db.close();}
});

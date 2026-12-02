import type { PGlite } from "@electric-sql/pglite";
import { asStudent, openTestDatabase } from "./harness";
export async function tradeFixture(through:string) {
  const db=await openTestDatabase(through);
  const [owner,borrower,other,admin,listing]=Array.from({length:5},()=>crypto.randomUUID());
  for(const id of [owner,borrower,other,admin]){
    await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)",[id,id+"@syuin.ac.kr",{terms:true}]);
  }
  await db.query("insert into user_roles values($1,'admin')",[admin]);
  await db.exec("update trade_settings set mock_enabled=true");
  await db.query(`with book as (insert into books(isbn,title,author,publisher,edition) values('9780306406157','캠퍼스 교재','저자','출판사','1판') returning id)
    insert into book_listings(id,book_id,university_id,owner_id,rental_price,reference_price,return_due,allow_buyout,available_at,location)
    select $1,id,'00000000-0000-4000-8000-000000000001',$2,15000,30000,current_date+120,true,now()+interval '1 day','학생회관' from book`,[listing,owner]);
  const login=(id:string)=>asStudent(db,id);
  async function request(who=borrower){
    await login(who);
    return (await db.query<{id:string}>("select request_rental($1) as id",[listing])).rows[0].id;
  }
  async function agree(id:string){
    await login(owner);
    await db.query("select trade_schedule($1,'approve',1)",[id]);
    await db.query("select trade_schedule($1,'accept',1)",[id]);
  }
  async function pay(id:string,result="success",purpose="rental",key=crypto.randomUUID()){
    return (await db.query<{id:string}>("select mock_trade_payment($1,$2,$3,$4) as id",[id,purpose,result,key])).rows[0].id;
  }
  async function reserve(){
    const id=await request();await agree(id);await login(borrower);await pay(id);return id;
  }
  async function renting(){
    const id=await reserve();
    await db.query("select confirm_trade($1,'handover',1)",[id]);
    await login(owner);await db.query("select confirm_trade($1,'handover',1)",[id]);
    return id;
  }
  return {db,owner,borrower,other,admin,listing,login,request,agree,pay,reserve,renting};
}
export async function state(db:PGlite,id:string){
  return (await db.query<{status:string}>("select status from rental_transactions where id=$1",[id])).rows[0]?.status;
}

import {expect,test} from 'vitest';
import {tradeFixture} from './trade-fixture';

test('가격 검토 후 운영자가 승인한 매물의 인계 후보를 대여자가 선택한다',async()=>{
 const f=await tradeFixture('01008_preserve_reviewed_slots.sql');const {db}=f;
 try{
   await f.login(f.owner);
   const places=(await db.query<{id:string;name:string}>('select id,name from campus_locations order by name')).rows;
   const path=f.owner+'/'+crypto.randomUUID()+'.png';
   await db.query("insert into storage.objects(bucket_id,name) values('book-photos',$1)",[path]);
   const at=(days:number)=>new Date(Date.now()+days*86400000).toISOString();
   const alternate=at(3);
   const payload={isbn:'9780132350884',title:'새 ISBN 교재',author:'저자',publisher:'출판사',edition:'1판',condition:'good',department:'학과',course:'과목',available_at:at(1),location_id:places[0].id,return_due:at(20).slice(0,10),alternatives:[{available_at:alternate,location_id:places[1].id}]};
   const listing=(await db.query<{id:string}>('select register_listing($1,$2) id',[payload,path])).rows[0].id;
   const book=(await db.query<{book_id:string;status:string}>('select book_id,status from book_listings where id=$1',[listing])).rows[0];
   expect(book.status).toBe('price_review');
   const slot=(await db.query<{id:string}>('select id from listing_availability where listing_id=$1',[listing])).rows[0].id;
   await f.login(f.admin);
   await db.query("select admin_manage('price',$1,'교재 가격 검토')",[{book:book.book_id,price:30000}]);
   await f.login(f.borrower);
   expect((await db.query('select id from available_handover_slots($1)',[listing])).rows).toEqual([{id:null},{id:slot}]);
   const trade=(await db.query<{id:string}>('select request_rental($1,$2) id',[listing,slot])).rows[0].id;
   expect((await db.query('select scheduled_at=$2::timestamptz as matches,location from appointment_proposals where transaction_id=$1',[trade,alternate])).rows).toEqual([{matches:true,location:places[1].name}]);
   await db.exec('reset role');
   await db.query('update book_listings set owner_id=$1 where id=$2',[f.other,listing]);
   await f.login(f.borrower);expect((await db.query('select id from available_handover_slots($1)',[listing])).rows).toEqual([{id:null}]);
 }finally{await db.close();}
});

test('기본·추가 일정 등록과 선택, 다른 대학 및 지난 대여 회차 접근 차단',async()=>{
 const f=await tradeFixture('01007_listing_availability.sql');const {db}=f;
 try{
   const book=(await db.query<{id:string}>('select book_id as id from book_listings where id=$1',[f.listing])).rows[0].id;
   await db.query("insert into book_price_reviews(book_id,reference_price,reason) values($1,30000,'테스트 가격')",[book]);
   const outsider=crypto.randomUUID(),campus=crypto.randomUUID();
   await db.query("insert into universities(id,name) values($1,'타 대학')",[campus]);
   await db.query("insert into university_domains(domain,university_id) values('other.invalid',$1)",[campus]);
   await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,'outside@other.invalid',now(),$2)",[outsider,{terms:true}]);
   await f.login(f.owner);
   const places=(await db.query<{id:string,name:string}>('select id,name from campus_locations order by name')).rows;
   const time=(days:number)=>new Date(Date.now()+days*86400000).toISOString();
   const path=f.owner+'/'+crypto.randomUUID()+'.png';
   await db.query("insert into storage.objects(bucket_id,name) values('book-photos',$1)",[path]);
   const primary=time(1), second=time(2);
   const payload={isbn:'9780306406157',title:'캠퍼스 교재',author:'저자',publisher:'출판사',edition:'1판',condition:'good',department:'학과',course:'과목',available_at:primary,location_id:places[0].id,return_due:time(10).slice(0,10)};
   await expect(db.query('select register_listing($1,$2)',[{...payload,alternatives:[{available_at:second,location_id:crypto.randomUUID()}]},path])).rejects.toThrow('추가 인계 후보');
   const id=(await db.query<{id:string}>('select register_listing($1,$2) id',[{...payload,alternatives:[{available_at:second,location_id:places[1].id}]},path])).rows[0].id;
   const slot=(await db.query<{id:string}>('select id from listing_availability where listing_id=$1',[id])).rows[0].id;
   await f.login(outsider);expect((await db.query('select id from listing_availability where id=$1',[slot])).rows).toEqual([]);
   await f.login(f.borrower);
   expect((await db.query('select id from available_handover_slots($1)',[id])).rows).toEqual([{id:null},{id:slot}]);
   await expect(db.query('select request_rental($1,$2)',[f.listing,slot])).rejects.toThrow('선택할 수 없는');
   const trade=(await db.query<{id:string}>('select request_rental($1,$2) id',[id,slot])).rows[0].id;
   expect((await db.query('select scheduled_at=$2::timestamptz as matches,location from appointment_proposals where transaction_id=$1',[trade,second])).rows).toEqual([{matches:true,location:places[1].name}]);
   expect((await db.query('select request_rental($1,$2) id',[id,slot])).rows).toEqual([{id:trade}]);
   await f.login(f.other);
   const oldClient=(await db.query<{id:string}>('select request_rental($1) id',[id])).rows[0].id;
   expect((await db.query('select scheduled_at=$2::timestamptz as matches from appointment_proposals where transaction_id=$1',[oldClient,primary])).rows).toEqual([{matches:true}]);
   await db.exec('reset role');await db.query("update book_listings set available_at=available_at+interval '1 day' where id=$1",[id]);
   await f.login(f.borrower);expect((await db.query('select id from listing_availability where id=$1',[slot])).rows).toEqual([]);
   await expect(db.query('select request_rental($1,$2)',[id,slot])).rejects.toThrow('선택할 수 없는');
 }finally{await db.close();}
});

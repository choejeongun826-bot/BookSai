import { beforeAll, afterAll, test, expect } from 'vitest';
import { type PGlite } from '@electric-sql/pglite';
import { asStudent, openTestDatabase } from './harness';
import { imageType, isbn13 } from '../../src/lib/catalog';

let db:PGlite, book:string, location:string;
const owner=crypto.randomUUID(), neighbor=crypto.randomUUID(), outsider=crypto.randomUUID();
const isbn='9780132350884';
beforeAll(async()=>{
  db=await openTestDatabase('00102_catalog.sql');
  const university=crypto.randomUUID();
  await db.query("insert into universities(id,name) values($1,'다른 대학')",[university]);
  await db.query("insert into university_domains(domain,university_id) values('campus.invalid',$1)",[university]);
  for(const [id,email] of [[owner,'owner@syuin.ac.kr'],[neighbor,'reader@syuin.ac.kr'],[outsider,'reader@campus.invalid']]){
    await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)",[id,email,{terms:true}]);
  }
  book=(await db.query<{id:string}>("insert into books(isbn,title,author,publisher,edition) values($1,'테스트 교재','테스트 저자','테스트 출판사','1판') returning id",[isbn])).rows[0].id;
  location=(await db.query<{id:string}>('select id from campus_locations limit 1')).rows[0].id;
});
afterAll(async()=>{await db?.close();});
test('ISBN-13 체크섬과 업로드 이미지 형식을 검증한다',()=>{
  expect(isbn13('978-0-13-235088-4')).toBe(isbn);expect(isbn13('9780132350885')).toBeNull();
  expect(imageType(new TextEncoder().encode('<svg></svg>'))).toBeNull();
  expect(imageType(new Uint8Array([137,80,78,71,13,10,26,10]))?.type).toBe('image/png');
});
test('동일 판본의 유효 표본 다섯 건을 요구하고 이상가·다른 판본을 제외한다',async()=>{
  await db.exec('reset role');
  const other=crypto.randomUUID();
  await db.query("insert into books(id,isbn,title,author,publisher,edition) values($1,'9780201616224','다른 판본','저자','출판사','2판')",[other]);
  await db.query("insert into book_price_samples(book_id,source,source_ref,observed_on,price_type,price) select $1,'자료',i::text,current_date,'sold',12000 from generate_series(1,4)i",[book]);
  await db.query("insert into book_price_samples(book_id,source,source_ref,observed_on,price_type,price) values($1,'자료','1',current_date,'sold',5000)",[other]);
  await asStudent(db,owner);
  expect((await db.query<{q:{reference:number|null;count:number}}>('select quote_book($1) q',[book])).rows[0].q).toMatchObject({reference:null,count:4});
  await db.exec('reset role');
  await db.query("insert into book_price_samples(book_id,source,source_ref,observed_on,price_type,price) values($1,'자료','5',current_date,'sold',12000),($1,'자료','6',current_date,'sold',100000)",[book]);
  await asStudent(db,owner);
  expect((await db.query<{q:unknown}>('select quote_book($1) q',[book])).rows[0].q).toMatchObject({reference:12000,count:5,type:'sold'});
});
test('등록 RPC가 대여료를 산정하고 동일 대학에만 매물과 사진을 공개한다',async()=>{
  await db.exec('reset role');
  const listingISBN='9780306406157';
  const fixture=(await db.query<{id:string}>("insert into books(isbn,title,author,publisher,edition) values($1,'등록 교재','저자','출판사','1판') returning id",[listingISBN])).rows[0];
  await db.query("insert into book_price_reviews(book_id,reference_price,reason) values($1,12000,'등록 테스트 기준가')",[fixture.id]);
  await asStudent(db,owner);
  const path=owner+'/'+crypto.randomUUID()+'.jpg';
  await db.query("insert into storage.objects(bucket_id,name) values('book-photos',$1)",[path]);
  const payload={isbn:listingISBN,title:'등록 교재',author:'저자',publisher:'출판사',edition:'1판',condition:'good',department:'전산',course:'소프트웨어',location_id:location,available_at:new Date(Date.now()+86400000).toISOString(),return_due:new Date(Date.now()+90*86400000).toISOString().slice(0,10),rental_price:1};
  await expect(db.query('select register_listing($1,$2)',[{...payload,edition:'다른 판'},path])).rejects.toThrow();
  const listing=(await db.query<{id:string}>('select register_listing($1,$2) id',[payload,path])).rows[0].id;
  await asStudent(db,neighbor);
  expect((await db.query("select rental_price,reference_price from catalog where id=$1 and search_text like '%소프트웨어%'",[listing])).rows).toEqual([{rental_price:6000,reference_price:12000}]);
  expect((await db.query("select name from storage.objects where name=$1",[path])).rows).toHaveLength(1);
  await expect(db.query("update book_listings set rental_price=1 where id=$1",[listing])).rejects.toThrow();
  await asStudent(db,outsider);
  expect((await db.query("select id from catalog where id=$1",[listing])).rows).toHaveLength(0);
  expect((await db.query("select name from storage.objects where name=$1",[path])).rows).toHaveLength(0);
});

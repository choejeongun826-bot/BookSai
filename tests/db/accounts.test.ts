import { test, expect } from 'vitest';
import { tradeFixture } from './trade-fixture';
test('프로필 변경, 정상 반납 절약액과 모의 정산, 거래 중 탈퇴 차단 및 완료 후 익명화',async()=>{
 const f=await tradeFixture('01003_accounts.sql');const {db}=f;
 try{
   const id=await f.renting();
   await f.login(f.borrower);await db.query("select edit_profile('새 닉네임','생명과학과')");
   expect((await db.query("select nickname,department from profiles where id=auth.uid()")).rows).toEqual([{nickname:'새 닉네임',department:'생명과학과'}]);
   await db.exec('reset role; alter table auth.users add column deleted_at timestamptz');
   await expect(db.query('update auth.users set deleted_at=now() where id=$1',[f.owner])).rejects.toThrow('진행 중인 거래');
   await f.login(f.owner);await db.query("select trade_schedule($1,'propose',1,now()+interval '5 days','도서관')",[id]);await f.login(f.borrower);
   await db.query("select trade_schedule($1,'accept',2)",[id]);await db.query("select confirm_trade($1,'return',2)",[id]);
   await f.login(f.owner);await db.query("select confirm_trade($1,'return',2)",[id]);
   expect((await db.query('select awaiting::int from my_finances() where mock')).rows).toEqual([{awaiting:15000}]);
   await f.login(f.admin);await db.query('select settle_mock_trade($1)',[id]);
   await f.login(f.borrower);expect((await db.query('select savings::int from my_finances() where mock')).rows).toEqual([{savings:14100}]);
   await f.login(f.owner);expect((await db.query('select paid::int,rental_earnings::int from my_finances() where mock')).rows).toEqual([{paid:15000,rental_earnings:15000}]);
   await db.exec('reset role');await db.query('update auth.users set deleted_at=now() where id=$1',[f.owner]);
   expect((await db.query("select nickname,department from profiles where id=$1",[f.owner])).rows).toEqual([{nickname:'탈퇴한 학생',department:''}]);
   expect((await db.query('select status from book_listings where id=$1',[f.listing])).rows).toEqual([{status:'hidden'}]);
   await f.login(f.owner);expect((await db.query("select id from rental_transactions")).rows).toEqual([]);
   await expect(db.query("select submit_support('support','테스트')")).rejects.toThrow('탈퇴한 계정');
   await f.login(f.borrower);expect((await db.query('select status from rental_transactions where id=$1',[id])).rows).toEqual([{status:'COMPLETED'}]);
 }finally{await db.close();}
});

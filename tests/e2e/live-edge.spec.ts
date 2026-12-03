import { test,expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';
import { apiAs, credentials, live, localDate } from './live-helpers';

test.skip(!live,'BOOKSAI_LIVE_E2E=1과 로컬 테스트 스택 필요');
type Actor=Awaited<ReturnType<typeof apiAs>>;
function service(){
  const config=credentials(), key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!key || new URL(config.url).port!=='55321')throw Error('임시 데이터 준비에는 책사이 로컬 서비스 키가 필요합니다.');
  return createClient(config.url,key,{auth:{autoRefreshToken:false,persistSession:false}});
}
async function must<T>(operation:PromiseLike<{data:T,error:{message:string}|null}>):Promise<NonNullable<T>>{
  const result=await operation;if(result.error)throw Error(result.error.message);
  return result.data as NonNullable<T>;
}
async function fixture(){
  const [owner,borrower,extra,admin]=await Promise.all(['owner','borrower','extra','admin'].map(apiAs));
  const book=await must(owner.db.from('books').select('isbn,title,author,publisher,edition').eq('id','10000000-0000-4000-8000-000000000001').single());
  const location=await must(owner.db.from('campus_locations').select('id').limit(1).single());
  const path=owner.user.id+'/'+crypto.randomUUID()+'.png';
  await must(owner.db.storage.from('book-photos').upload(path,await readFile('scripts/demo-covers/1.png'),{contentType:'image/png'}));
  const listing=await must(owner.db.rpc('register_listing',{payload:{...book,condition:'good',department:'컴퓨터공학부',course:'E2E 실습',available_at:localDate(1)+'T12:00:00+09:00',return_due:localDate(7),allow_buyout:true,location_id:location.id},photo_path:path}));
  async function agree(actor:Actor){
    const trade=await must(actor.db.rpc('request_rental',{p_listing:listing}));
    for(const action of ['approve','accept'])await must(owner.db.rpc('trade_schedule',{p_trade:trade,p_version:1,p_action:action}));
    return trade as string;
  }
  const pay=(actor:Actor,id:string,purpose='rental',result='success',key=crypto.randomUUID())=>actor.db.rpc('mock_trade_payment',{p_trade:id,p_purpose:purpose,p_result:result,p_key:key});
  return {owner,borrower,extra,admin,listing,agree,pay};
}
test('동시 결제·D-7 중복방지·합의 인수 및 소유권 이전',async()=>{
  const f=await fixture();
  const a=await f.agree(f.borrower), b=await f.agree(f.extra);
  const keys=[crypto.randomUUID(),crypto.randomUUID()];
  const results=await Promise.all([f.pay(f.borrower,a,'rental','success',keys[0]),f.pay(f.extra,b,'rental','success',keys[1])]);
  const winners=results.map((r,i)=>r.error?null:i).filter(i=>i!==null);
  expect(winners).toHaveLength(1);
  const i=winners[0], student=[f.borrower,f.extra][i], trade=[a,b][i];
  expect(await must(f.pay(student,trade,'rental','success',keys[i]))).toBe(results[i].data);
  for(const actor of [f.owner,student])await must(actor.db.rpc('confirm_trade',{p_trade:trade,p_kind:'handover',p_version:1}));
  const privileged=service();
  await must(privileged.rpc('generate_reminders'));await must(privileged.rpc('generate_reminders'));
  for(const actor of [f.owner,student]){
    expect(await must(actor.db.from('notifications').select('body').eq('transaction_id',trade).eq('category','return_due'))).toEqual([{body:expect.stringContaining('7일')}]);
  }
  const due=(await must(student.db.from('rental_transactions').select('return_due').eq('id',trade).single())).return_due;
  await must(student.db.rpc('trade_buyout',{p_trade:trade,p_action:'request',p_amount:7500,p_terms:'교내에서 합의한 인수'}));
  await must(f.owner.db.rpc('trade_buyout',{p_trade:trade,p_action:'approve',p_amount:null,p_terms:null}));
  await must(f.pay(student,trade,'buyout','failed'));
  expect(await must(student.db.from('rental_transactions').select('status,return_due').eq('id',trade).single())).toEqual({status:'BUYOUT_APPROVED',return_due:due});
  await must(f.pay(student,trade,'buyout'));
  expect(await must(student.db.from('book_listings').select('owner_id,status').eq('id',f.listing).single())).toEqual({owner_id:student.user.id,status:'transferred'});
});
test('7분 전 신고 차단 및 운영자 귀책 확인 후 환불·경고',async()=>{
  const f=await fixture(),trade=await f.agree(f.borrower);
  await must(f.pay(f.borrower,trade));
  const report=()=>f.borrower.db.rpc('file_report',{p_trade:trade,p_kind:'handover_no_show',p_details:'인계 장소 미도착 신고'});
  expect((await report()).error?.message).toContain('7분');
  // Advance only the appointment created by this test, in its disposable localhost database.
  const clock=service();
  const moved=await must(clock.from('appointment_proposals').update({scheduled_at:new Date(Date.now()-8*60000).toISOString()}).eq('transaction_id',trade).eq('version',1).select('id'));
  expect(moved).toHaveLength(1);
  const id=await must(report());
  expect(await must(f.borrower.db.from('refunds').select('id').eq('transaction_id',trade))).toEqual([]);
  await must(f.admin.db.rpc('decide_report',{p_report:id,p_resolution:'owner_no_show',p_reason:'테스트 약속과 당사자 기록 확인'}));
  const refunded=await must(f.borrower.db.from('refunds').select('amount').eq('transaction_id',trade).single());
  const paid=await must(f.borrower.db.from('payments').select('amount').eq('transaction_id',trade).eq('status','success').single());
  expect(refunded.amount).toBe(paid.amount);
  expect(await must(f.owner.db.from('penalties').select('kind').eq('transaction_id',trade))).toEqual([{kind:'owner_no_show'}]);
});

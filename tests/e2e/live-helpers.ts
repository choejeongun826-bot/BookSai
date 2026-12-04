import { expect, type Browser, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { exportStudentScene } from './student-tour';

if (existsSync('.env.test.local')) process.loadEnvFile('.env.test.local');
export const live=process.env.BOOKSAI_LIVE_E2E==='1';
export const actorEmail=(name:string)=>name==='outsider'?'outsider@other-booksai.test':name+'@booksai.test';
export function onlyLocal(raw:string) {
  const url=new URL(raw);
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('실거래 테스트는 로컬 테스트 스택에서만 실행합니다.');
  return url;
}
export function credentials(){
  const password=process.env.BOOKSAI_TEST_PASSWORD;
  const raw=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!password||!raw||!key)throw Error('로컬 Supabase와 seed-demo 환경변수를 설정해 주세요.');
  return {url:onlyLocal(raw).origin,password,key};
}
export async function apiAs(name:string){
  const {url,password,key}=credentials();
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data,error}=await db.auth.signInWithPassword({email:actorEmail(name),password});
  if(error||!data.user)throw Error('로컬 데모 계정으로 로그인할 수 없습니다: '+name);
  return {db,user:data.user};
}
export async function login(browser:Browser,baseURL:string,name:string,width=1100){
  const context=await browser.newContext({baseURL:onlyLocal(baseURL).origin,viewport:{width,height:940},timezoneId:'Asia/Seoul'});
  const page=await context.newPage();await page.goto('/auth');
  await page.getByLabel('학교 이메일',{exact:true}).fill(actorEmail(name));
  await page.getByLabel('비밀번호',{exact:true}).fill(credentials().password);
  await page.getByRole('button',{name:'로그인',exact:true}).click();
  await expect(page).toHaveURL(/\/books(?:\?|$)/);
  return page;
}
export async function capture(page:Page,name:string){
  console.info("Capturing screen:",name);
  const ready = {
    'listing-form': page.getByRole('button',{name:'교재 등록하기',exact:true}),
    'listing-detail': page.getByRole('button',{name:'찜하기',exact:true}),
    'rental-request': page.getByRole('button',{name:'이 일정으로 대여 신청',exact:true}),
    'trade-detail': page.getByRole('button',{name:'교재 전달 확인',exact:true}),
    'return': page.getByRole('button',{name:'반납 수령 확인',exact:true}),
    'admin-dashboard': page.getByRole('heading',{name:'운영 관리',exact:true}),
    'campus-home': page.getByRole('heading',{name:'최근 등록된 교재',exact:true})
  } as const;
  const control=ready[name as keyof typeof ready];
  if(!control)throw new Error('Unknown screenshot: '+name);
  await expect(control).toBeVisible();
  await mkdir('docs/screens',{recursive:true});
  await page.evaluate(()=>window.scrollTo(0,0));
  await expect.poll(()=>page.locator('main img:visible, article img:visible').evaluateAll(nodes=>nodes.every(node=>(node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth>0)),{timeout:10000}).toBe(true);
  await page.screenshot({path:'docs/screens/'+name+'.png',fullPage:true,timeout:15000});
  await exportStudentScene(page,name);
}
export async function press(page:Page,name:string){console.info("Submitting:",name);await page.getByRole('button',{name,exact:true}).click();}
export function localDate(days:number){return new Date(Date.now()+9*3600000+days*86400000).toISOString().slice(0,10);}
export const bookTitle='캠퍼스 생물학 실습';
export function freshISBN(){
  const n='978'+(Math.floor(Math.random()*1000000000)).toString().padStart(9,'0');
  const sum=[...n].reduce((s,v,i)=>s+Number(v)*(i%2?3:1),0);
  return n+((10-sum%10)%10);
}
export async function fillListing(page:Page,isbn:string){
  await page.goto('/books/new');
  await page.locator('[name=isbn]').fill(isbn);
  await page.locator('[name=title]').fill(bookTitle);
  await page.locator('[name=author]').fill('책사이 연구회');
  await page.locator('[name=publisher]').fill('캠퍼스 교재실');
  await page.locator('[name=edition]').fill('개정 2판');
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=460;c.height=600;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#197365';ctx.fillRect(0,0,460,600);ctx.fillStyle='#dcf1bf';ctx.fillRect(0,300,460,300);
    ctx.fillStyle='#fff';ctx.font='bold 45px sans-serif';ctx.fillText('캠퍼스 생물학',32,100);ctx.fillText('실습',32,162);
    ctx.font='22px sans-serif';ctx.fillText('개정 2판',32,254);ctx.fillStyle='#197365';ctx.font='20px sans-serif';ctx.fillText('책사이 연구회 · 테스트용 교재',32,553);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[name=photo]').setInputFiles({name:'practice.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('[name=course]').fill('기초 생물학');await page.locator('[name=department]').fill('생명과학과');
  await page.locator('[name=notes]').fill('앞표지에 이름표가 있습니다.');
  await page.locator('[name=location_id]').selectOption({index:1});
  await page.locator('[name=available_at]').fill(localDate(1)+'T10:00');
  await page.locator('[name=return_due]').fill(localDate(7));
  await page.locator('[name=allow_buyout]').check();
}

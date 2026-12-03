import Link from 'next/link';
import {CampusAds} from '@/components/ads';
import {student,photos} from '@/lib/catalog-server';
import {conditionNames,type Listing} from '@/lib/catalog';
import {CatalogCards} from '@/components/catalog-cards';

type Params=Record<string,string|undefined>;
export default async function Books({searchParams}:{searchParams:Promise<Params>}) {
  const [{db,user},p]=await Promise.all([student(),searchParams]);
  const page=Math.min(10000,Math.max(1,Math.floor(Number(p.page)||1)));
  let query=db.from('catalog').select('*',{count:'exact'});
  const esc=(v:string)=>v.slice(0,100).replace(/[\\%_]/g,'\\$&');
  if(p.q) query=query.ilike('search_text','%'+esc(p.q)+'%');
  if(p.department) query=query.ilike('department','%'+esc(p.department)+'%');
  if(p.condition && Object.hasOwn(conditionNames,p.condition)) query=query.eq('condition',p.condition);
  if(p.max && /^\d{1,8}$/.test(p.max)) query=query.lte('rental_price',Number(p.max));
  if(p.available) query=query.eq('status','available');
  if(p.mine) query=query.eq('owner_id',user.id);
  if(p.favorites) {
    const fav=await db.from('favorites').select('listing_id').eq('user_id',user.id);
    if(fav.error) throw new Error('찜 목록 조회에 실패했습니다.');
    query=query.in('id',fav.data.length ? fav.data.map(f=>f.listing_id) : ['00000000-0000-0000-0000-000000000000']);
  }
  const {data,error,count}=await query.order(p.sort==='price'?'rental_price':'created_at',{ascending:p.sort==='price'}).order('id').range((page-1)*24,page*24-1);
  if(error) throw new Error('교재를 불러오지 못했습니다.');
  const rows=data as Listing[];
  const urls=await photos(db,rows.map(r=>r.id));
  const link=(n:number)=>'/books?'+new URLSearchParams({...Object.fromEntries(Object.entries(p).filter((x):x is [string,string]=>typeof x[1]==='string')),page:String(n)});
  return <main className="container space-y-7"><header><h1 className="text-3xl font-bold">{p.mine?'내 등록 교재':p.favorites?'찜한 교재':'교재 찾기'}</h1></header>
    <form className="grid gap-3 rounded-2xl bg-slate-50 p-5 sm:grid-cols-3 [&_input]:rounded-lg [&_select]:rounded-lg [&_input]:border [&_select]:border [&_input]:bg-white [&_select]:bg-white [&_input]:p-2 [&_select]:p-2">
    <input className="sm:col-span-2" aria-label="교재 검색어" placeholder="제목, 과목, ISBN, 저자 또는 출판사" name="q" defaultValue={p.q}/>
    <input name="department" aria-label="학과" defaultValue={p.department} placeholder="학과"/>
    <input name="max" aria-label="최대 대여료" min="0" type="number" defaultValue={p.max} placeholder="최대 대여료 (원)"/>
    <select name="condition" aria-label="교재 상태" defaultValue={p.condition}><option value="">모든 교재 상태</option>{Object.entries(conditionNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    <select name="sort" aria-label="정렬" defaultValue={p.sort}><option value="recent">최근 등록순</option><option value="price">낮은 가격순</option></select>
    {p.mine && <input type="hidden" name="mine" value="1"/>}{p.favorites && <input type="hidden" name="favorites" value="1"/>}
    <label className="flex items-center gap-2"><input type="checkbox" name="available" defaultChecked={!!p.available}/>대여 가능만 보기</label>
    <button className="primary sm:col-start-3">검색하기</button></form>
    <p>{count?.toLocaleString('ko-KR')}개 매물</p>{rows.length?<CatalogCards rows={rows} urls={urls}/>:<p className="empty-panel">조건에 맞는 교재가 없습니다. <Link href="/books">전체 교재 보기</Link></p>}
    <nav className="flex gap-4">{page>1 && <Link href={link(page-1)}>이전</Link>}{(count??0)>page*24 && <Link href={link(page+1)}>다음</Link>}</nav>
    <CampusAds placement="search"/></main>;
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import {z} from 'zod';
import {favorite} from '../actions';
import {student,photos} from '@/lib/catalog-server';
import {type Listing,conditionNames,won} from '@/lib/catalog';
import {BookPhoto} from '@/components/catalog-cards';
import '../catalog.css';

export default async function BookDetail({params}:{params:Promise<{id:string}>}){
  const {id}=await params;if(!z.uuid().safeParse(id).success)notFound();
  const {db,user}=await student();
  const {data,error}=await db.from('catalog').select('*').eq('id',id).maybeSingle();
  if(error)throw new Error('교재 정보를 불러오지 못했습니다.');if(!data)notFound();
  const book=data as Listing;
  const [images,owner,fav,settings]=await Promise.all([photos(db,[id]),db.rpc('listing_owner_name',{target:id}),db.from('favorites').select('listing_id').eq('listing_id',id).eq('user_id',user.id).maybeSingle(),db.from('trade_settings').select('platform_fee,operating_fee').single()]);
  if(settings.error)throw new Error('거래 수수료를 확인할 수 없습니다.');
  const fee=settings.data.platform_fee,cost=settings.data.operating_fee,total=book.rental_price+fee+cost;
  const own=user.id===book.owner_id,review=book.status==='price_review';
  const alternatives=await db.rpc('available_handover_slots',{p_listing:id});
  if(alternatives.error)throw Error('인계 후보를 불러오지 못했습니다.');
  const slots=(alternatives.data as {id:string|null;available_at:string;location:string}[]).map(s=>({...s,id:s.id||'primary'}));
  const available=book.status==='available' && slots.length>0;
  const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'long',timeStyle:'short'});
  return <article className="book-detail space-y-7"><Link href="/books" className="compare-link">교재 목록</Link><div className="grid gap-7 md:grid-cols-2">
  <div className="detail-photo"><BookPhoto src={images[id]} title={book.title}/></div>
  <section className="space-y-4"><p className="text-sm text-teal-800">{book.department} · {book.course}</p><h1 className="text-3xl font-bold">{book.title}</h1><p>{book.author} · {book.publisher}</p>
  <dl className="detail-spec"><dt>판본</dt><dd>{book.edition}</dd><dt>ISBN</dt><dd>{book.isbn}</dd><dt>소유자</dt><dd>{owner.data||'학생'} · 학교 인증</dd><dt>교재 상태</dt><dd>{conditionNames[book.condition]}</dd><dt>필기·훼손</dt><dd>{book.notes||'작성된 내용 없음'}</dd></dl>
  <div className="flex flex-wrap gap-4"><Link className="compare-link" href={'/books?q='+book.isbn}>동일 ISBN 매물 비교</Link><form action={favorite}><input type="hidden" name="id" value={id}/><input type="hidden" name="desired" value={fav.data?'remove':'add'}/><button className="compare-link">{fav.data?'찜 해제':'찜하기'}</button></form></div></section></div>
  <div className="grid gap-6 md:grid-cols-2"><section className="space-y-3 rounded-xl bg-slate-50 p-5"><h2 className="text-xl font-bold">교내 인계와 반납</h2><dl className="detail-spec"><dt>인계 가능 일정</dt><dd>{slots.length?<ul>{slots.map(s=><li key={s.id}>{date.format(new Date(s.available_at))} · {s.location}</li>)}</ul>:'신청할 수 있는 일정 없음'}</dd><dt>반납 기한</dt><dd>{book.return_due}</dd><dt>인수</dt><dd>{book.allow_buyout?'양측 합의 후 가능':'허용하지 않음'}</dd></dl></section>
  <section className="space-y-3 rounded-xl bg-slate-50 p-5"><h2 className="text-xl font-bold">대여 금액</h2>{review?<p>가격 근거를 검토 중입니다.</p>:<dl className="detail-spec"><dt>중고 기준가격</dt><dd>{won(book.reference_price)}{book.price_basis.type==='asking'?' (판매 호가 참고가격)':''}</dd><dt>한 학기 대여료</dt><dd>{won(book.rental_price)}</dd><dt>거래 수수료</dt><dd>{won(fee)}</dd><dt>운영원가 반영분</dt><dd>{won(cost)} (설정값)</dd><dt>보증금</dt><dd>0원</dd></dl>}</section></div>
  <div className="detail-price"><strong>{review?'가격 검토 중':'최종 금액 '+won(total)}</strong>{own?<Link className="primary" href="/books?mine=1">내 등록 교재</Link>:available?<Link className="primary" href={'/trades/new?listing='+id}>대여 신청</Link>:<span>신청할 수 없는 매물</span>}</div></article>;
}

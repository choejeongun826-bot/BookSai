import Link from 'next/link';
import {BookOpen} from 'lucide-react';
import {conditionNames,won,type Listing} from '@/lib/catalog';
export function BookPhoto({src,title}:{src?:string;title:string}) {
  return src ? <div className="aspect-[4/3] overflow-hidden bg-slate-100 rounded-xl">
    {/* Supabase provides an expiring URL with a deployment-specific hostname. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="h-full w-full object-contain" src={src} alt={title+' 교재 사진'} /></div> :
    <div className="flex aspect-[4/3] items-center justify-center gap-2 rounded-xl bg-[#e6eeeb] text-teal-900"><BookOpen aria-hidden="true"/><span>표지 미등록</span></div>;
}
export function CatalogCards({rows,urls}:{rows:Listing[];urls:Record<string,string>}) {
  return <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{rows.map(b=><Link key={b.id} href={'/books/'+b.id} className="block min-w-0 space-y-1 rounded-xl">
    <BookPhoto src={urls[b.id]} title={b.title}/><small className="text-slate-600">{b.department || b.course} · {conditionNames[b.condition]}</small>
    <h3 className="font-bold">{b.title}</h3><p className="text-sm text-slate-600">{b.edition} · {b.author}</p>
    <strong className="text-[#193b60]">{b.status==='price_review'?'가격 검토 중':won(b.rental_price)}</strong></Link>)}</div>;
}

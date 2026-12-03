'use client';
import { useCallback, useRef, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { registerBook } from '@/app/books/actions';
import { isbn13, conditionNames, won } from '@/lib/catalog';
import { CatalogScan } from './catalog-scan';

type Bibliography = {isbn:string;title:string;author:string;publisher:string;edition:string};
const fields = [['title','교재명',240],['author','저자',160],['publisher','출판사',160],['edition','판본',80]] as const;

async function preparePhoto(file:File) {
  if(file.size<=800000) return file;
  if(file.size>16_000_000) throw new Error('16MB 이하의 교재 사진을 선택해 주세요.');
  const bitmap=await createImageBitmap(file);
  try {
    const ratio=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('이미지 압축을 지원하지 않습니다.');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.75));
    if(!blob||blob.size>800000)throw new Error('사진을 800KB 이하로 줄여 주세요.');
    return new File([blob],'book.jpg',{type:'image/jpeg'});
  } finally { bitmap.close(); }
}

export function CatalogForm({locations,department}:{locations:{id:string;name:string}[];department:string}){
  const {register,getValues,setValue}=useForm<Bibliography>();
  const [notice,setNotice]=useState('');const [quote,setQuote]=useState('');
  const [busy,setBusy]=useState(false);const [pending,startTransition]=useTransition();
  const sequence=useRef(0);
  const lookup=useCallback(async(raw:string)=>{
    const code=isbn13(raw),id=++sequence.current;setQuote('');setNotice('');
    if(!code){setBusy(false);setNotice('책 뒷면의 ISBN-13을 확인해 주세요.');return;}
    setBusy(true);
    try{
      const response=await fetch('/books/isbn?isbn='+code,{cache:'no-store'});
      const data=await response.json();
      if(id!==sequence.current)return;
      if(!response.ok)throw new Error(data.message || '서지정보 조회에 실패했습니다.');
      if(data.book){for(const [name] of fields)setValue(name,String(data.book[name]||''));}
      setNotice(data.message || '조회한 교재명과 판본을 확인해 주세요.');
      setQuote(data.quote?.reference?'중고 기준가격 '+won(data.quote.reference)+' · 대여료 '+won(Math.round(data.quote.reference/2)):'등록 후 운영자가 가격 근거를 검토합니다.');
    }catch{if(id===sequence.current)setNotice('교재 정보를 직접 입력하거나 다시 조회해 주세요.');}
    finally{if(id===sequence.current)setBusy(false);}
  },[setValue]);
  const scanned=useCallback((isbn:string)=>{setValue('isbn',isbn);void lookup(isbn);},[setValue,lookup]);
  const [submitError,setSubmitError]=useState('');
  const [extraSlots,setExtraSlots]=useState<string[]>([]);
  return <form className="catalog-form" onSubmit={event=>{
    event.preventDefault();const form=new FormData(event.currentTarget);
    startTransition(async()=>{
      setSubmitError('');
      const file=form.get('photo');
      if(file instanceof File && file.size){try {form.set('photo',await preparePhoto(file));} catch{setSubmitError('사진을 읽을 수 없습니다. 작은 JPG, PNG 또는 WebP 파일을 선택해 주세요.');return;}}
      const error=await registerBook('',form);if(error)setSubmitError(error);
    });}}>
    <fieldset><legend>교재와 판본</legend><label>ISBN-13<div className="flex gap-2"><input {...register('isbn')} onInput={()=>{sequence.current++;setBusy(false);setQuote('');setNotice('');}} required maxLength={22} placeholder="978…" inputMode="numeric"/><button type="button" className="shrink-0 rounded-lg border px-4" onClick={()=>void lookup(getValues('isbn')||'')}> {busy?'조회 중':'ISBN 조회'} </button></div></label>
      <CatalogScan onScan={scanned}/>{notice&&<p role="status">{notice}</p>}
      {fields.map(([name,label,max])=><label key={name}>{label}<input {...register(name)} maxLength={max} required /></label>)}
    </fieldset><fieldset><legend>교재 상태 및 과목</legend>
      <label>실제 교재 사진<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required/></label>
      <label>보관 상태<select name="condition" defaultValue="good">{Object.entries(conditionNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>필기 및 훼손 내용<textarea name="notes" rows={3} maxLength={1500} placeholder="밑줄, 이름 표기, 손상된 페이지 등"/></label>
      <label>관련 과목<input name="course" required maxLength={100}/></label><label>학과<input name="department" defaultValue={department} required maxLength={80}/></label></fieldset>
    <fieldset><legend>대여 조건</legend><p>{quote||'동일 판본의 중고 기준가격으로 대여료를 산정합니다.'}</p>
      <label>교내 인계 장소<select name="location_id" required defaultValue=""><option value="" disabled>장소 선택</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <label>인계 가능 일시 (한국 시간)<input type="datetime-local" name="available_at" required/></label><label>반납 기한<input type="date" name="return_due" required/></label>
      {extraSlots.map((id,i)=><div className="grid gap-2 rounded-xl border border-slate-300 p-3" key={id}>
        <label>추가 인계 장소 {i+1}<select name="alternative_location" required defaultValue=""><option disabled value="">장소 선택</option>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>추가 인계 일시 {i+1} (한국 시간)<input name="alternative_at" type="datetime-local" required/></label>
        <button type="button" className="justify-self-end underline" onClick={()=>setExtraSlots(slots=>slots.filter(s=>s!==id))}>후보 삭제</button></div>)}
      {extraSlots.length<4&&<button type="button" className="justify-self-start underline" onClick={()=>setExtraSlots(slots=>[...slots,crypto.randomUUID()])}>다른 인계 일정 추가</button>}
      <label className="inline-check"><input type="checkbox" name="allow_buyout"/>합의에 의한 인수 허용</label>
    </fieldset>{submitError&&<p role="alert">{submitError}</p>}<button className="primary" disabled={pending||busy}>{pending?'등록 중…':'교재 등록하기'}</button></form>;
}

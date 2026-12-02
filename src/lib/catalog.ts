import {z} from 'zod';

export function isbn13(value:string) {
  const isbn=value.replace(/[\s-]/g,'');
  if(!/^97[89]\d{10}$/.test(isbn)) return null;
  return [...isbn].reduce((total,ch,i)=>total+Number(ch)*(i%2?3:1),0)%10===0 ? isbn : null;
}
export const conditionNames: Record<string,string> = {new:'새 책에 가까움',good:'깨끗함',used:'사용감 있음'};
export const listingInput=z.object({
  isbn:z.string().transform(isbn13).pipe(z.string()),title:z.string().trim().min(1).max(240),author:z.string().trim().min(1).max(160),
  publisher:z.string().trim().min(1).max(160),edition:z.string().trim().min(1).max(80),
  condition:z.enum(['new','good','used']),course:z.string().trim().min(1).max(100),department:z.string().trim().min(1).max(80),
  location_id:z.uuid(),available_at:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).transform(value=>value+':00+09:00'),
  return_due:z.iso.date(),notes:z.string().trim().max(1500),allow_buyout:z.string().optional().transform(value=>value==='on'),
});
export const won=(v:number)=>v.toLocaleString('ko-KR')+'원';
export function imageType(bytes:Uint8Array): {type:string;ext:string}|null {
  if(bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return {type:'image/jpeg',ext:'jpg'};
  if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)) return {type:'image/png',ext:'png'};
  const signature=(start:number,size:number)=>String.fromCharCode(...bytes.slice(start,start+size));
  return signature(0,4)==='RIFF' && signature(8,4)==='WEBP' ? {type:'image/webp',ext:'webp'} : null;
}
export type Listing = {id:string;book_id:string;owner_id:string;university_id:string; title:string;isbn:string;author:string;publisher:string;edition:string;
  course:string;department:string;status:string;location:string;notes:string;condition:string;allow_buyout:boolean;
  available_at:string;return_due:string;rental_price:number;reference_price:number;price_basis:{type?:string;count?:number};created_at:string};

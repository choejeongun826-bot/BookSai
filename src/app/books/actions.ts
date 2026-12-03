'use server';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {z} from 'zod';
import {student} from '@/lib/catalog-server';
import {listingInput,imageType} from '@/lib/catalog';

export async function registerBook(_state:string, form:FormData) {
  const payload=listingInput.safeParse(Object.fromEntries(form));
  if(!payload.success) return 'ISBN, 교재 정보와 인계 일정을 확인해 주세요.';
  const times=form.getAll('alternative_at'),places=form.getAll('alternative_location');
  if(times.length!==places.length)return '추가 후보의 장소와 시간을 입력해 주세요.';
  const alternatives=z.array(z.object({available_at:listingInput.shape.available_at,location_id:z.uuid()})).max(4)
    .safeParse(times.map((time,i)=>({available_at:time,location_id:places[i]})));
  if(!alternatives.success)return '추가 인계 후보를 확인해 주세요.';
  const file=form.get('photo');
  if(!(file instanceof File) || file.size===0 || file.size>800_000) return '800KB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.';
  const bytes=new Uint8Array(await file.arrayBuffer());
  const format=imageType(bytes);
  if(!format) return 'JPG, PNG 또는 WebP 이미지 파일을 선택해 주세요.';
  const {db,user}=await student();
  const path=user.id+'/'+crypto.randomUUID()+'.'+format.ext;
  const {error:uploadError}=await db.storage.from('book-photos').upload(path,bytes,{contentType:format.type});
  if(uploadError) return '교재 사진 업로드에 실패했습니다. 다시 시도해 주세요.';
  const {data,error}=await db.rpc('register_listing',{payload:{...payload.data,alternatives:alternatives.data},photo_path:path});
  if(error) {
    await db.storage.from('book-photos').remove([path]);
    return error.code==='P0001'?error.message:'교재를 등록하지 못했습니다. 입력한 정보를 확인해 주세요.';
  }
  revalidatePath('/books'); revalidatePath('/'); redirect('/books/'+data);
}
export async function favorite(form:FormData) {
  const id=z.uuid().parse(form.get('id')); const {db,user}=await student();
  const toggled=form.get('desired')==='add'?
    await db.from('favorites').upsert({user_id:user.id,listing_id:id},{ignoreDuplicates:true}):
    await db.from('favorites').delete().match({user_id:user.id,listing_id:id});
  if(toggled.error) throw new Error('찜 목록을 변경하지 못했습니다.');
  revalidatePath('/books/'+id); revalidatePath('/books');
}

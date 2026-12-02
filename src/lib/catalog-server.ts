import 'server-only';
import {createClient} from '@/lib/supabase/server';
import {configured} from '@/lib/supabase/config';
import {redirect} from 'next/navigation';

export async function student() {
  if(!configured) redirect('/auth');
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user) redirect('/auth');
  const {data:campus,error}=await db.rpc('current_university');
  if(error) throw new Error('학교 인증 정보를 불러오지 못했습니다.');
  if(!campus) redirect('/auth?message='+encodeURIComponent('학교 이메일 인증을 완료해 주세요.'));
  return {db,user,campus:String(campus)};
}
export async function photos(db:Awaited<ReturnType<typeof createClient>>, ids:string[]) {
  const urls:Record<string,string>={};
  if(!ids.length) return urls;
  const images=await db.from('book_images').select('listing_id,path').in('listing_id',ids);
  if(images.error) throw new Error('교재 사진 목록을 불러오지 못했습니다.');
  if(images.data.length) {
    const {data}=await db.storage.from('book-photos').createSignedUrls(images.data.map(i=>i.path),300);
    const byPath=new Map(data?.map(i=>[i.path,i.signedUrl]));
    for(const item of images.data) {
      const url=byPath.get(item.path);
      if(url) urls[item.listing_id]=url;
    }
  }
  return urls;
}

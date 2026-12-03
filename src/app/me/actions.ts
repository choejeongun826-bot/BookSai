'use server';
import { createClient as isolatedClient } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { connection } from '@/lib/supabase/config';

export async function editProfile(form:FormData) {
  const db=await createClient();
  const {error}=await db.rpc('edit_profile',{p_nickname:String(form.get('nickname')||''),p_department:String(form.get('department')||'')});
  if(error)redirect('/me?notice=profile-error');
  revalidatePath('/me');redirect('/me?notice=saved');
}

export async function closeAccount(form:FormData) {
  const db=await createClient(),{data:{user}}=await db.auth.getUser();
  if(!user?.email)redirect('/auth');
  if(form.get('confirm')!=='on')redirect('/me/close?notice=confirm');
  const blocker=await db.rpc('my_closure_blocker');
  if(blocker.error||blocker.data)redirect('/me/close?notice=blocked');
  const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!serviceKey)redirect('/me/close?notice=unavailable');
  const {url,key}=connection();
  const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
  const verifier=isolatedClient(url,key,options);
  const pwd=String(form.get('password')||'');
  if(!pwd||pwd.length>128)redirect('/me/close?notice=password');
  const {data:proof,error:proofError}=await verifier.auth.signInWithPassword({email:user.email,password:pwd});
  if(proofError||proof.user?.id!==user.id)redirect('/me/close?notice=password');
  // Remove only the fresh verification session. Failure elsewhere must preserve normal signed-in access.
  await verifier.auth.signOut({scope:'local'});
  const service=isolatedClient(url,serviceKey,options);
  const {error}=await service.auth.admin.deleteUser(user.id,true);
  if(error)redirect('/me/close?notice=retry');
  await db.auth.signOut({scope:'local'});
  redirect('/auth?message='+encodeURIComponent('회원탈퇴를 완료했습니다.'));
}

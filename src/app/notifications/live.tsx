"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
export function LiveInbox({id}:{id:string}) {
  const router=useRouter();
  useEffect(()=>{
    const client=createClient();
    const channel=client.channel("my-notifications:"+id).on("postgres_changes",{event:"INSERT",schema:"public",table:"notifications",filter:"user_id=eq."+id},()=>router.refresh()).subscribe();
    return ()=>{void client.removeChannel(channel);};
  },[router,id]);
  return null;
}
export function PushControl(){
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const key=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
 if(!key)return null;
 async function configure(enable:boolean){
   setBusy(true);
   try{
     if(!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) throw Error("이 브라우저에서는 기기 알림을 지원하지 않습니다.");
     if(enable && await Notification.requestPermission()!=="granted")throw Error("브라우저의 알림 권한을 확인해 주세요.");
     const registration=await navigator.serviceWorker.getRegistration();
     if(!registration?.active) throw Error("알림 서비스를 준비 중입니다. 새로고침 후 다시 시도해 주세요.");
     const previous=await registration.pushManager.getSubscription();
     const appKey=Uint8Array.from(atob(key!.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
     const subscription=enable?previous || await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:appKey}):previous;
     if(subscription){
       const keys=subscription.toJSON().keys;
       const {error}=await createClient().rpc("configure_push",{p_endpoint:subscription.endpoint,p_auth:enable?keys?.auth:null,p_key:enable?keys?.p256dh:null});
       if(error){if(enable && !previous)await subscription.unsubscribe();throw Error("기기 알림 설정을 저장하지 못했습니다.");}
       if(!enable)await subscription.unsubscribe();
     }
     setNotice(enable?"이 기기에서 알림을 받습니다.":"이 기기의 알림을 해제했습니다.");
   }catch(error){setNotice(error instanceof Error? error.message:"기기 알림을 변경하지 못했습니다.");}
   finally{setBusy(false);}
 }
 return <div className="my-4 flex flex-wrap gap-3"><button type="button" className="primary" disabled={busy} onClick={()=>void configure(true)}>기기 알림 허용</button><button type="button" disabled={busy} onClick={()=>void configure(false)}>기기 알림 해제</button><span aria-live="polite">{notice}</span></div>;
}

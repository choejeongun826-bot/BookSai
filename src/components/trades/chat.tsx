"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/browser";
import {seoul} from "@/lib/trades";

type Message={id:string;body:string;sender_id:string;created_at:string;image_path:string|null};
export default function Chat({id,viewer,participant}:{id:string;viewer:string;participant:boolean}) {
  const db=useMemo(()=>createClient(),[]);
  const router=useRouter();
  const [messages,setMessages]=useState<Message[]>([]);
  const [receipt,setReceipt]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [unread,setUnread]=useState(0);
  const [open,setOpen]=useState(false);
  const load=useCallback(async()=>{
    const [history,reads]=await Promise.all([
      db.from("chat_messages").select("id,body,sender_id,created_at,image_path").eq("transaction_id",id).order("created_at",{ascending:true}),
      db.from("chat_reads").select("user_id,read_at").eq("transaction_id",id)
    ]);
    if(history.error){setError("채팅을 불러오지 못했습니다.");return;}
    setMessages(history.data);
    const lastRead=reads.data?.find(r=>r.user_id===viewer)?.read_at??"";
    setUnread(history.data.filter(m=>m.sender_id!==viewer&&m.created_at>lastRead).length);
    setReceipt(reads.data?.find(r=>r.user_id!==viewer)?.read_at??"");
    if(open&&participant){await db.rpc("read_trade_chat",{p_trade:id});setUnread(0);}
  },[db,id,viewer,open,participant]);
  useEffect(()=>{
    const initial=setTimeout(()=>void load(),0);
    const channel=db.channel("trade-"+id).on("postgres_changes",{event:"INSERT",schema:"public",table:"chat_messages",filter:"transaction_id=eq."+id},()=>void load())
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"transaction_events",filter:"transaction_id=eq."+id},()=>router.refresh()).subscribe();
    const timer=setInterval(()=>{if(document.visibilityState==="visible"){void load();router.refresh();}},15000);
    return ()=>{clearTimeout(initial);clearInterval(timer);void db.removeChannel(channel);};
  },[load,db,id,router]);
  async function send(form:HTMLFormElement) {
    setBusy(true);setError("");
    try{
      const data=new FormData(form);
      const file=data.get("image");
      let path:string|null=null;
      if(file instanceof File && file.size){
        const types:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
        if(!types[file.type]||file.size>5242880) throw Error("JPG, PNG, WebP 사진을 5MB 이하로 올려주세요.");
        path=`${id}/${viewer}/${crypto.randomUUID()}.${types[file.type]}`;
        const res=await db.storage.from("trade-media").upload(path,file);
        if(res.error) throw Error("사진을 올리지 못했습니다.");
      }
      const {error}=await db.rpc("send_trade_message",{p_trade:id,p_body:String(data.get("body")??""),p_image:path});
      if(error) throw Error(error.message);
      form.reset();await load();
    }catch(e){setError(e instanceof Error?e.message:"전송에 실패했습니다.");}finally{setBusy(false);}
  }
  async function showPhoto(path:string){
    const {data,error}=await db.storage.from("trade-media").createSignedUrl(path,60);
    if(error||!data){setError("사진을 열 수 없습니다.");return;}
    window.location.assign(data.signedUrl);
  }
  return <details className="trade-card" onToggle={e=>setOpen(e.currentTarget.open)}><summary>거래 채팅 {unread>0?`· 안 읽음 ${unread}`:""}</summary>
    <ul className="trade-chat">{messages.map(m=><li key={m.id}><small>{m.sender_id===viewer?"나":"거래 참여자"} · {seoul(m.created_at)} {m.sender_id===viewer&&receipt>=m.created_at?"· 읽음":""}</small><p>{m.body}</p>{m.image_path&&<button type="button" onClick={()=>void showPhoto(m.image_path!)}>첨부 사진 보기</button>}</li>)}</ul>
    {error&&<p role="alert">{error}</p>}
    {participant&&<form onSubmit={e=>{e.preventDefault();void send(e.currentTarget);}}><label>메시지<textarea name="body" maxLength={2000}/></label><label>상태·증빙 사진<input name="image" type="file" accept="image/jpeg,image/png,image/webp"/></label><button disabled={busy}>{busy?"전송 중":"보내기"}</button></form>}</details>;
}

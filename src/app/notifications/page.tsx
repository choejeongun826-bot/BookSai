import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { configured } from "@/lib/supabase/config";
import { markRead, openAlert, savePreferences } from "./actions";
import { LiveInbox, PushControl } from "./live";
export default async function Notifications({searchParams}:{searchParams:Promise<{saved?:string}>}){
  if(!configured)return <section className="home-section"><h1 className="text-3xl font-bold">알림</h1><p>학교 계정으로 로그인하면 거래 알림을 받을 수 있어요.</p><Link href="/auth" className="primary">로그인</Link></section>;
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect("/auth");
  const [inbox,prefs,{saved}]=await Promise.all([
    db.from("notifications").select("id,body,created_at,read_at").order("created_at",{ascending:false}).limit(100),
    db.from("notification_preferences").select("chat,reminders").eq("user_id",user.id).maybeSingle(),searchParams]);
  if(inbox.error||prefs.error) throw Error("알림을 불러오지 못했습니다.");
  return <section className="mx-auto grid max-w-2xl gap-5"><LiveInbox id={user.id}/><div className="section-title"><h1 className="text-3xl font-bold">알림</h1>{inbox.data.some(n=>!n.read_at)&&<form action={markRead}><button>모두 읽음</button></form>}</div>
    {!inbox.data.length&&<p className="empty-panel">아직 받은 알림이 없습니다.</p>}
    <ul>{inbox.data.map(n=><li key={n.id} className="border-b border-slate-200"><form action={openAlert}><input type="hidden" name="id" value={n.id}/><button className="grid w-full gap-1 py-4 text-left"><strong>{!n.read_at&&<span className="mr-2 text-teal-700">새 알림</span>}{n.body}</strong><time className="text-sm text-slate-600" dateTime={n.created_at}>{new Date(n.created_at).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}</time></button></form></li>)}</ul>
    <details className="rounded-xl border border-slate-200 p-4"><summary>알림 설정</summary><form action={savePreferences} className="mt-4 grid gap-3"><label><input type="checkbox" name="chat" defaultChecked={prefs.data?.chat??true}/> 새 채팅 알림</label><label><input type="checkbox" name="reminders" defaultChecked={prefs.data?.reminders??true}/> 인계·반납 일정 알림</label><button className="primary justify-self-start">저장</button></form><PushControl/></details>
    {saved==="1"&&<p role="status">알림 설정을 저장했습니다.</p>}</section>;
}

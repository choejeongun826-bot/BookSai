import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {isLocalDemo} from "./runtime";
import {z} from "zod";
const scenarioNames={pay_ok:"모의 결제 성공",pay_fail:"모의 결제 실패",handover:"양측 인계 확인",d7:"반납 D-7 알림",d1:"반납 D-1 알림",d0:"반납 당일 알림",no_show:"대여자 노쇼 · 분쟁 판정 및 부분 환불",return:"양측 반납 및 정산 대기",buyout:"합의 인수 및 추가금 모의 결제",settle:"모의 정산 완료"};
async function run(form:FormData){"use server";
 if(!isLocalDemo())notFound();const db=await createClient();
 const trade=z.uuid().parse(form.get("trade"));const action=String(form.get("action"));
 if(!Object.hasOwn(scenarioNames,action))throw Error("시나리오를 확인하세요.");
 const {error}=await db.rpc("run_local_scenario",{p_trade:trade,p_action:action});
 redirect("/admin/demo?result="+(error?"invalid":"done"));
}
export default async function Demo({searchParams}:{searchParams:Promise<{result?:string}>}){
 if(!isLocalDemo())notFound();const db=await createClient();
 const {data:admin}=await db.rpc("is_admin");if(admin!==true)notFound();
 const {data:trades,error}=await db.from("rental_transactions").select("id,title,status").eq("is_mock",true).order("created_at",{ascending:false}).limit(100);
 if(error)throw Error("모의 거래를 읽을 수 없습니다.");
 const {result}=await searchParams;
 return <section className="mx-auto grid max-w-xl gap-4"><Link href="/admin">운영 관리로 돌아가기</Link><h1 className="text-3xl font-bold">개발용 거래 테스트</h1>
 <p>가상 계정 간 거래를 선택하세요. 양측 확인과 결제는 해당 계정의 거래 처리 함수를 실행하며 결과를 거래 상세에 기록합니다.</p>
 <form action={run} className="grid gap-4"><label>테스트 거래<select name="trade" required className="block w-full rounded border p-2">{trades.map(t=><option key={t.id} value={t.id}>{t.title} · {t.status} · {t.id.slice(-4)}</option>)}</select></label>
 <label>실행 동작<select name="action" className="block w-full rounded border p-2">{Object.entries(scenarioNames).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
 <button className="primary" disabled={!trades.length}>시나리오 실행</button></form>{result&&<p role="status">{result==="done"?"실행했습니다.":"거래 상태 또는 시연 계정을 확인하세요."}</p>}</section>;
}

// datetime-local fields are displayed in Korea time. Use UTC getters on a KST-shifted timestamp
// so this calculation gives identical results on Vercel and in the browser.
export function suggestedReturnTime(handover:string, due:string, now=Date.now()):string {
  const koreanOffset=9*60*60*1000;
  const first=new Date(Date.parse(handover)+koreanOffset);
  const deadline=new Date(due+"T00:00:00Z");
  if(!Number.isFinite(first.getTime())||!Number.isFinite(deadline.getTime()))return "";
  const daysBack=(deadline.getUTCDay()-first.getUTCDay()+7)%7;
  deadline.setUTCDate(deadline.getUTCDate()-daysBack);
  deadline.setUTCHours(first.getUTCHours(),first.getUTCMinutes(),0,0);
  if(deadline.getTime()-koreanOffset<=now)return "";
  return deadline.toISOString().slice(0,16);
}

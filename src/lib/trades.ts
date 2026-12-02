export const won = (n: number) => new Intl.NumberFormat("ko-KR").format(n)+"원";
export const seoul = (s: string) => new Intl.DateTimeFormat("ko-KR", {timeZone:"Asia/Seoul",dateStyle:"medium",timeStyle:"short"}).format(new Date(s));
const labels: Record<string,string> = {
  REQUESTED:"승인 대기",NEGOTIATING:"일정 조율",PAYMENT_PENDING:"결제 대기",RESERVED:"인계 예정",
  HANDOVER_PENDING:"상대방 인계 확인 대기",RENTING:"대여 중",RETURN_PENDING:"반납 예정",
  BUYOUT_REQUESTED:"인수 승인 대기",BUYOUT_APPROVED:"인수 결제 대기",SETTLEMENT_PENDING:"정산 대기",
  COMPLETED:"거래 완료",CANCELLED:"취소",DISPUTED:"분쟁 검토",REFUNDED:"환불 완료"
};
export function statusName(value:string) { return labels[value] ?? value; }

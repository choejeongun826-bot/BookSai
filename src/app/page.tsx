import Link from "next/link";
import { HomeHero } from "@/components/home-hero";
export default function Home(){return <><HomeHero/><section className="home-section"><h2>우리 학교 교재</h2><p>학교 이메일로 인증하면 캠퍼스에 등록된 교재를 볼 수 있어요.</p><Link className="primary" href="/auth">학교 인증하기</Link></section></>}

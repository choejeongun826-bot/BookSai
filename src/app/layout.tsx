import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/static/pretendard.css";
import "./globals.css";
import { Navigation } from "@/components/navigation";
import { Providers } from "@/components/providers";
import { OfflineRegistration } from "@/components/offline-registration";
import { AppInstallProvider } from "@/components/app-install";
export const metadata: Metadata={ title:{default:"책사이 · 캠퍼스 교재 대여",template:"%s · 책사이"}, description:"같은 학교 학생과 교재를 빌리고 돌려주는 캠퍼스 교재 대여 서비스" };
export const viewport: Viewport={themeColor:"#193b60",viewportFit:"cover"};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="ko"><body><a className="skip" href="#content">본문으로 이동</a><Providers><AppInstallProvider><OfflineRegistration/><Navigation/><div className="container" id="content">{children}</div></AppInstallProvider></Providers></body></html>; }

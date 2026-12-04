"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

type InstallPrompt = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallState = {
  prompt: InstallPrompt | null;
  installed: boolean;
  consume(prompt: InstallPrompt): void;
};

const InstallContext = createContext<InstallState | null>(null);

export function AppInstallProvider({ children }: { children: React.ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    function savePrompt(event: Event) {
      event.preventDefault();
      setInstalled(false);
      setPrompt(event as InstallPrompt);
    }
    function markInstalled() {
      setPrompt(null);
      setInstalled(true);
    }
    window.addEventListener("beforeinstallprompt", savePrompt);
    window.addEventListener("appinstalled", markInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", savePrompt);
      window.removeEventListener("appinstalled", markInstalled);
    };
  }, []);

  function consume(event: InstallPrompt) {
    // The browser allows each prompt to be used only once.
    setPrompt(current => current === event ? null : current);
  }
  return <InstallContext.Provider value={{ prompt, installed, consume }}>{children}</InstallContext.Provider>;
}

const standaloneMode = "(display-mode: standalone)";
function subscribeToDisplayMode(listener: () => void) {
  const media = window.matchMedia(standaloneMode);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function deviceMode() {
  const device = navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia(standaloneMode).matches || device.standalone) return "installed";
  if (/iPad|iPhone|iPod/.test(device.userAgent) || (device.platform === "MacIntel" && device.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(device.userAgent)) return "android";
  return "desktop";
}

const guidance = {
  ios: "Safari에서 공유 메뉴를 열고 ‘홈 화면에 추가’를 선택하세요. ‘웹 앱으로 열기’ 옵션이 보이면 켠 뒤 ‘추가’를 누르세요.",
  android: "브라우저 메뉴에서 ‘앱 설치’ 또는 ‘홈 화면에 추가’를 찾아 선택하세요.",
  desktop: "브라우저 주소창이나 메뉴에 설치 항목이 있으면 선택하세요.",
};

export function AppInstallControl() {
  const state = useContext(InstallContext)!;
  const mode = useSyncExternalStore(subscribeToDisplayMode, deviceMode, () => "loading" as const);
  const [notice, setNotice] = useState("");
  const [waiting, setWaiting] = useState(false);

  async function requestInstall() {
    const event = state.prompt;
    if (!event || waiting) return;
    state.consume(event);
    setWaiting(true);
    setNotice("");
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      setNotice(outcome === "accepted" ? "기기에 설치를 요청했습니다." : "설치 창을 닫았습니다.");
    } catch {
      setNotice("설치 창을 열 수 없습니다.");
    } finally {
      setWaiting(false);
    }
  }

  if (mode === "loading") return null;
  return <section aria-labelledby="app-install-title">
    <h2 id="app-install-title">책사이 앱 설치</h2>
    {state.installed || mode === "installed" ? <p role="status">이 기기에 책사이가 설치되어 있습니다.</p> : <>
      {state.prompt || waiting
        ? <button type="button" className="primary" onClick={requestInstall} disabled={waiting}>앱 설치하기</button>
        : <p>{guidance[mode]}</p>}
      <p role="status">{notice}</p>
    </>}
  </section>;
}

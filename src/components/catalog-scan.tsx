'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { isbn13 } from '@/lib/catalog';

type Scanner = {detect(el:HTMLVideoElement):Promise<{rawValue:string}[]>};
type Platform = Window & { BarcodeDetector?:new (options:{formats:string[]})=>Scanner };

function cameraReader() {
  const Detector = (window as Platform).BarcodeDetector;
  let native: Scanner | undefined;
  if (Detector) {
    try { native = new Detector({ formats: ['ean_13'] }); } catch { /* EAN-13 is optional. */ }
  }
  let fallback: ReturnType<typeof import('@/lib/isbn-image-reader').createImageReader> | undefined;
  return async (video: HTMLVideoElement) => {
    if (native) {
      try {
        const codes = await native.detect(video);
        return codes.map(code => isbn13(code.rawValue)).find(Boolean) ?? null;
      } catch { native = undefined; }
    }
    fallback ??= (await import('@/lib/isbn-image-reader')).createImageReader();
    return fallback(video);
  };
}

export function CatalogScan({onScan}:{onScan:(isbn:string)=>void}) {
  const [active,setActive]=useState(false);
  const [readingPhoto,setReadingPhoto]=useState(false);
  const photoRequest=useRef(0);
  useEffect(()=>()=>{photoRequest.current++;},[]);
  const [message,setMessage]=useState('');
  const view=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    if(!active)return;
    let stopped=false;
    let stream:MediaStream|undefined;
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function scan() {
      try {
        if(!navigator.mediaDevices?.getUserMedia) throw new Error();
        const read=cameraReader();
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
        if(stopped||!view.current) { stream.getTracks().forEach(t=>t.stop());return; }
        view.current.srcObject=stream;
        await view.current.play();
        async function next() {
          if(stopped||!view.current)return;
          try {
            const code=await read(view.current);
            if(stopped)return;
            if(code){ onScan(code);setActive(false);return; }
            timer=setTimeout(()=>void next(),300);
          } catch {if(!stopped){setMessage('스캔을 마치지 못했습니다. ISBN을 입력해 주세요.');setActive(false);}}
        }
        void next();
      } catch {if(!stopped){setMessage('이 기기에서는 카메라를 사용할 수 없습니다. ISBN을 입력해 주세요.');setActive(false);}}
    }
    void scan();
    return ()=>{stopped=true;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());};
  },[active,onScan]);
  async function scanPhoto(file: File) {
    const request = ++photoRequest.current;
    setMessage('');
    if (file.size > 16_000_000) {
      setMessage('16MB 이하의 바코드 사진을 선택해 주세요.');
      return;
    }
    setReadingPhoto(true);
    const url = URL.createObjectURL(file);
    try {
      const photo = new Image();
      photo.src = url;
      await photo.decode();
      const { createImageReader } = await import('@/lib/isbn-image-reader');
      if (request !== photoRequest.current) return;
      const code = createImageReader()(photo);
      if (code) onScan(code);
      else setMessage('사진에서 ISBN을 찾지 못했습니다. 책 뒷면의 바코드가 선명한 사진을 선택해 주세요.');
    } catch {
      if (request === photoRequest.current) setMessage('사진을 읽을 수 없습니다. JPG 또는 PNG 사진을 선택해 주세요.');
    } finally {
      URL.revokeObjectURL(url);
      if (request === photoRequest.current) setReadingPhoto(false);
    }
  }
  return <div className="space-y-2"><button type="button" disabled={readingPhoto} className="flex items-center gap-2 underline" onClick={()=>{setMessage('');setActive(!active);}}><Camera size={17}/>{active?'스캔 닫기':'바코드 스캔'}</button>
    {!active && <label>바코드 사진 선택<input type="file" accept="image/jpeg,image/png,image/webp" disabled={readingPhoto} onChange={event=>{
      const file=event.currentTarget.files?.[0];
      event.currentTarget.value='';
      if(file)void scanPhoto(file);
    }}/></label>}
    {readingPhoto&&<p role="status">바코드 사진을 읽는 중입니다.</p>}
    {active&&<video ref={view} muted playsInline className="mt-2 max-h-56 rounded-lg" aria-label="교재 바코드 카메라"/>}
    {message&&<p role="status">{message}</p>}</div>;
}

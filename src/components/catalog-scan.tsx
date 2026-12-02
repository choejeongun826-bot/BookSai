'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { isbn13 } from '@/lib/catalog';

type Scanner = {detect(el:HTMLVideoElement):Promise<{rawValue:string}[]>};
type Platform = Window & { BarcodeDetector?:new (options:{formats:string[]})=>Scanner };

export function CatalogScan({onScan}:{onScan:(isbn:string)=>void}) {
  const [active,setActive]=useState(false);
  const [message,setMessage]=useState('');
  const view=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    if(!active)return;
    let stopped=false;
    let stream:MediaStream|undefined;
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function scan() {
      try {
        const Detector=(window as Platform).BarcodeDetector;
        if(!Detector || !navigator.mediaDevices?.getUserMedia) throw new Error();
        const reader=new Detector({formats:['ean_13']});
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
        if(stopped||!view.current) { stream.getTracks().forEach(t=>t.stop());return; }
        view.current.srcObject=stream;
        await view.current.play();
        async function next() {
          if(stopped||!view.current)return;
          try {
            const codes=await reader.detect(view.current);
            if(stopped)return;
            const code=codes.map(c=>isbn13(c.rawValue)).find(Boolean);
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
  return <div><button type="button" className="flex items-center gap-2 underline" onClick={()=>{setMessage('');setActive(!active);}}><Camera size={17}/>{active?'스캔 닫기':'바코드 스캔'}</button>
    {active&&<video ref={view} muted playsInline className="mt-2 max-h-56 rounded-lg" aria-label="교재 바코드 카메라"/>}
    {message&&<p role="status">{message}</p>}</div>;
}

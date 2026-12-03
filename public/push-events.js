self.addEventListener("push",event=>{
 let id;
 try{id=event.data?.json()?.id;}catch{ /* Payload can be empty. */ }
 event.waitUntil(self.registration.showNotification("책사이 알림",{body:"알림함에서 새 소식을 확인하세요.",icon:"/icons/book-192.png",tag:typeof id==="string"?id:undefined}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const url=new URL("/notifications",self.location.origin);
  for(const client of await self.clients.matchAll({type:"window"})){
   if(new URL(client.url).origin===url.origin && "navigate" in client){await client.navigate(url.href);return client.focus();}
  }
  return self.clients.openWindow(url.href);
 })());
});

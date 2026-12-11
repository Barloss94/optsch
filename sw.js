'use strict';
// A push-only service worker: never cache or intercept authenticated requests.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let msg={};try{msg=event.data?.json()||{};}catch{}
 const base=self.registration.scope;
 const target=new URL(String(msg.path||'meldingen/').replace(/^\/+/,''),base);
 const safe=target.href.startsWith(base)?target.href:new URL('meldingen/',base).href;
 event.waitUntil(self.registration.showNotification(String(msg.title||'OPTSCH').slice(0,100),{
 body:String(msg.body||'Je hebt een nieuwe OPTSCH-melding.').slice(0,500),
 icon:new URL('optsch-icon.svg',base).href,tag:String(msg.tag||'optsch-notification').slice(0,200),
 data:{url:safe},renotify:false
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
 const base=self.registration.scope;
 let target;try{target=new URL(event.notification.data?.url||'meldingen/',base);if(!target.href.startsWith(base))throw Error();}catch{target=new URL('meldingen/',base);}
 const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const existing=windows.find(c=>c.url===target.href);
 if(existing)return existing.focus();
 return self.clients.openWindow(target.href);
 })());
});

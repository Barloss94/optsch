import { createClient } from "jsr:@supabase/supabase-js@2.108.1";
import * as webpush from "jsr:@negrel/webpush@0.5.0";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
async function rpc(name:string,args:Record<string,unknown>={}){
 const {data,error}=await db.rpc(name,args);
 if(error)throw new Error(name+": "+error.message);
 return data;
}
function allowedEndpoint(value:string){
 try{const u=new URL(value);return u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&(/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname));}catch{return false;}
}
Deno.serve(async req=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const token=req.headers.get("X-OPTSCH-Worker");if(!token||!/^[a-f0-9]{64}$/.test(token))return new Response("Unauthorized",{status:401});
 let config;
 try{
 const pair=await webpush.generateVapidKeys({extractable:true});
 config=await rpc("optsch_push_worker_keys",{p_token:token,p_public_key:await webpush.exportApplicationServerKey(pair),p_key_pair:await webpush.exportVapidKeys(pair)});
 }
 catch{return new Response("Unauthorized",{status:401});}
 try{
 if(!config.public_key||!config.keys)throw new Error("VAPID initialization failed");
 const keys=await webpush.importVapidKeys(config.keys);
 const app=await webpush.ApplicationServer.new({contactInformation:"https://optsch.eu",vapidKeys:keys});
 const jobs=await rpc("optsch_push_worker_claim");
 let sent=0,failed=0;
 for(let i=0;i<jobs.length;i+=5){
 await Promise.all(jobs.slice(i,i+5).map(async (j:any)=>{
 let outcome="retry";
 try{
  if(!allowedEndpoint(j.subscription.endpoint))outcome="failed";
  else{
   const subscriber=app.subscribe(j.subscription);
   const payload=JSON.stringify({title:j.title,body:j.body,path:j.path,tag:j.event_key});
   const response=await subscriber.pushTextMessage(payload,{ttl:3600});
   if(response instanceof Response&&!response.ok)throw {status:response.status};
   outcome="sent";sent++;
  }
 }catch(e:any){
  const status=Number(e?.response?.status??e?.status??e?.statusCode);
  outcome=status===404||status===410?"expired":status===400||status===401||status===403?"failed":"retry";failed++;
 }
 await rpc("optsch_push_worker_finish",{p_event_key:j.event_key,p_subscription_id:j.subscription_id,p_lease:j.lease,p_outcome:outcome});
 }));
 }
 return Response.json({claimed:jobs.length,sent,failed});
 }catch(e){console.error("OPTSCH worker processing failed",e instanceof Error?e.message.slice(0,200):"error");return Response.json({error:"Worker processing failed"},{status:500});}
});

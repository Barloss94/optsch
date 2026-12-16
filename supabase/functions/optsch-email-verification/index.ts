const allowed = new Set(["https://optsch.eu","https://www.optsch.eu"]);
const endpoint = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const resend = Deno.env.get("RESEND_AUTH_API_KEY");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function claims(token:string) {
 const part=token.split(".")[1]; if(!part)throw Error("token");
 return JSON.parse(atob(part.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(part.length/4)*4,"=")));
}
async function rpc(name:string,args:Record<string,unknown>) {
 const res=await fetch(endpoint+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify(args)});
 if(!res.ok)throw Error("database");
 return await res.json();
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
 if(allowed.has(origin))headers["Access-Control-Allow-Origin"]=origin;
 const reply=(status:number,result:Record<string,unknown>)=>new Response(JSON.stringify(result),{status,headers});
 if(origin&&!allowed.has(origin))return reply(403,{status:"denied"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{status:"method_not_allowed"});
 try{
  const token=(req.headers.get("authorization")||"").match(/^Bearer ([^ ]+)$/i)?.[1];
  if(!token||!endpoint||!anon||!service)return reply(401,{status:"denied"});
  const userResponse=await fetch(endpoint+"/auth/v1/user",{headers:{apikey:anon,Authorization:"Bearer "+token}});
  if(!userResponse.ok)return reply(401,{status:"denied"});
  const user=await userResponse.json();
  const c=claims(token);
  if(!uuid.test(user.id||"")||c.sub!==user.id||!uuid.test(c.session_id||""))return reply(401,{status:"denied"});
  // Read only a bounded body, including requests with no Content-Length.
  const reader=req.body?.getReader();
  if(!reader)return reply(400,{status:"invalid"});
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1024){await reader.cancel();return reply(413,{status:"invalid"});}chunks.push(value);}
  const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
  let body;try{body=JSON.parse(new TextDecoder().decode(raw));}catch{return reply(400,{status:"invalid"});}
  const args={p_user:user.id,p_session:c.session_id};
  if(body?.action==="request"){
   if(!resend)return reply(503,{status:"delivery_unavailable"});
   const purposes:Record<string,string>={optsch_archive_joint_plan:"Seizoen definitief afsluiten",optsch_execute_account_removal:"Eigen account definitief verwijderen",ohc_archive_and_start_new:"OHC-seizoen archiveren",ohc_reset_current:"OHC-toernooi wissen",reopen_season:"Seizoen heropenen",delete_season:"Seizoen verwijderen",delete_history:"Historische resultaten verwijderen",change_permissions:"Beheerdersrechten wijzigen",activate_finance:"Financieel systeem activeren",change_email:"E-mailadres wijzigen",optsch_email_set_preference:"Beveiligingsinstelling wijzigen"};
   const scoped=typeof body.purpose==="string";
   if(scoped&&(!Object.hasOwn(purposes,body.purpose)||!body.target||typeof body.target!=="object"||Array.isArray(body.target)))return reply(400,{status:"invalid"});
   const purpose=scoped?purposes[body.purpose]:"Inloggen of beheersessie verifiëren";
   const result=await rpc(scoped?"optsch_email_issue_action":"optsch_email_issue",scoped?{...args,p_action:body.purpose,p_target:body.target}:args);
   if(result.status!=="issued")return reply(result.status==="rate_limited"?429:403,{status:result.status});
   const response=await fetch("https://api.resend.com/emails",{
    method:"POST",headers:{Authorization:"Bearer "+resend,"Content-Type":"application/json","Idempotency-Key":"optsch-auth/"+result.challenge_id},
    body:JSON.stringify({from:"OPTSCH Beveiliging <security@optsch.eu>",to:[result.email],subject:"OPTSCH – "+purpose,text:"Handeling: "+purpose+". Je OPTSCH-verificatiecode is "+result.code+". Deze code is vijf minuten geldig. Deel deze code met niemand. Heb je niet geprobeerd in te loggen? Negeer dan deze e-mail.",html:"<h2>OPTSCH-verificatie</h2><p>Handeling: "+purpose+"</p><p>Je eenmalige verificatiecode is:</p><p style='font-size:28px;letter-spacing:5px;font-weight:bold'>"+result.code+"</p><p>Deze code is vijf minuten geldig. Deel deze code met niemand.</p><p>Heb je niet geprobeerd in te loggen? Negeer dan deze e-mail.</p>",tags:[{name:"purpose",value:"email_verification"}]})
   });
   if(!response.ok)return reply(502,{status:"delivery_failed"});
   return reply(200,{status:"sent",expires_in:300});
  }
  if(body?.action==="verify"){
   if(typeof body.code!=="string"||!/^\d{6}$/.test(body.code))return reply(400,{status:"invalid"});
   const result=await rpc("optsch_email_verify",{...args,p_code:body.code});
   return reply(result.status==="verified"?200:result.status==="denied"?403:400,{status:result.status});
  }
  return reply(400,{status:"invalid"});
 }catch{return reply(503,{status:"unavailable"});}
});
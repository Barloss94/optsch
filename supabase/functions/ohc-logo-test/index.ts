import { PNG } from "npm:pngjs@7.0.0";
import { Buffer } from "node:buffer";

const PROJECT = "https://lnlaqrljtwrxtfsyotnn.supabase.co";
const PUBLIC_KEY = "sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const ASSETS = "https://optsch.eu/ohc-logo-test/assets/v1/";
const FALLBACK = "https://barloss94.github.io/optsch/ohc-logo-test/assets/v1/";
const regions = [[218,367,363,477],[1018,383,1185,502]] as const;
const cors = {
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Access-Control-Expose-Headers":"X-OHC-Changed-Pixels, X-OHC-Outside-Pixels, X-OHC-Renderer",
  "Cache-Control":"no-store"
};
function error(status:number,message:string) {
  return new Response(JSON.stringify({error:message}),{status,headers:{...cors,"Content-Type":"application/json"}});
}
async function asset(name:string) {
  for (const root of [ASSETS,FALLBACK]) {
    try {
      const r=await fetch(root+name,{signal:AbortSignal.timeout(8000)});
      if(!r.ok) continue;
      const bytes=Buffer.from(await r.arrayBuffer());
      if(bytes.length>8 && bytes[0]===137 && bytes[1]===80 && bytes[2]===78 && bytes[3]===71) return bytes;
    } catch { /* try alternative fixed asset origin */ }
  }
  throw new Error("Renderassets nog niet beschikbaar");
}
Deno.serve(async (req:Request)=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return error(405,"Gebruik POST");
  try {
    const auth=req.headers.get("Authorization");
    if(!auth?.startsWith("Bearer "))return error(401,"Log eerst in");
    const headers={Authorization:auth,apikey:PUBLIC_KEY,"Content-Type":"application/json"};
    const user=await fetch(PROJECT+"/auth/v1/user",{headers});
    if(!user.ok)return error(401,"Sessie ongeldig");
    const role=await fetch(PROJECT+"/rest/v1/rpc/is_admin",{method:"POST",headers,body:"{}"});
    if(!role.ok || await role.json()!==true)return error(403,"Alleen technisch admin");
    const {startYear,endYear}=await req.json();
    if(![startYear,endYear].every(y=>Number.isInteger(y)&&y>=2000&&y<=2099))return error(400,"Kies twee jaren tussen 2000 en 2099");
    const suffix=(n:number)=>String(n).slice(2);
    const [original,left,right]=await Promise.all([asset("original.png"),asset("0-"+suffix(startYear)+".png"),asset("1-"+suffix(endYear)+".png")]);
    const src=PNG.sync.read(original);
    if(src.width!==1254 || src.height!==1254)throw new Error("Onverwachte afmetingen");
    const result=new PNG({width:src.width,height:src.height});
    src.data.copy(result.data);
    for(const [i,bytes] of [left,right].entries()){
      const p=PNG.sync.read(bytes);
      const [x,y,X,Y]=regions[i];
      if(p.width!==X-x||p.height!==Y-y)throw new Error("Onjuiste paneelafmetingen");
      for(let j=0;j<p.height;j++){
        p.data.copy(result.data,((y+j)*src.width+x)*4,j*p.width*4,(j+1)*p.width*4);
      }
    }
    let changed=0,outside=0;
    for(let i=0;i<src.width*src.height;i++){
      const k=i*4;
      if(src.data[k]===result.data[k]&&src.data[k+1]===result.data[k+1]&&src.data[k+2]===result.data[k+2]&&src.data[k+3]===result.data[k+3])continue;
      changed++;
      const x=i%src.width,y=Math.floor(i/src.width);
      if(!regions.some(([a,b,c,d])=>x>=a&&x<c&&y>=b&&y<d))outside++;
    }
    if(outside!==0 || (startYear===2026&&endYear===2027&&changed!==0))throw new Error("Pixelcontrole mislukt");
    const output=PNG.sync.write(result,{deflateLevel:3});
    return new Response(new Uint8Array(output),{headers:{...cors,"Content-Type":"image/png","X-OHC-Changed-Pixels":String(changed),"X-OHC-Outside-Pixels":String(outside),"X-OHC-Renderer":"draft-v1"}});
  }catch(e){console.error("OHC logo lab:",e instanceof Error?e.message:"Unknown error");return error(500,"Renderen mislukt. Controleer of de nieuwste OPTSCH-publicatie klaar is.");}
});

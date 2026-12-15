(function(root){
'use strict';
const VERSION='1.0';
const enabled=()=>['optsch.eu','www.optsch.eu'].includes(root.location?.hostname);
const termsUrl=()=>new URL('/voorwaarden/v1.0.html',root.location.origin).href;
const allowed=['/','/ranking/','/osc/','/ohc/','/supercup/','/profiel/','/xp/','/meldingen/','/spelerbeheer/','/season-management/','/privacy/','/osc-spelers/'];
function safeNext(raw,origin){
 try{const u=new URL(raw||'/',origin);if(u.origin===origin&&!u.username&&!u.password&&allowed.includes(u.pathname))return u.pathname+u.search+u.hash;}catch{}
 return '/';
}
async function accepted(db){
 const {data,error}=await db.from('optsch_terms_acceptances').select('version,accepted_at').eq('version',VERSION).maybeSingle();
 if(error)throw error;
 return data||null;
}
async function requireTerms(db,next){
 if(!enabled())return true;
 if(await accepted(db))return true;
 const u=new URL('/voorwaarden/akkoord.html',root.location.origin);
 u.searchParams.set('next',safeNext(next||root.location.pathname+root.location.search,root.location.origin));
 root.location.replace(u.href);
 return false;
}
async function accept(db){
 const current=await accepted(db);if(current)return current;
 const {error}=await db.from('optsch_terms_acceptances').insert({version:VERSION});
 if(error&&error.code!=='23505')throw error;
 const row=await accepted(db);if(!row)throw Error('Akkoord is niet opgeslagen.');return row;
}
const api={VERSION,enabled,termsUrl,safeNext,accepted,require:requireTerms,accept};
root.OPTSCHTerms=api;
if(typeof module!=='undefined')module.exports=api;
})(globalThis);

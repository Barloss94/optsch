(function(root){
'use strict';
const enabled=()=>['optsch.eu','www.optsch.eu'].includes(root.location?.hostname);
const validVersion=v=>typeof v==='string'&&/^[0-9]+\.[0-9]+$/.test(v);
const termsUrl=release=>{if(!validVersion(release?.version))throw Error('Ongeldige voorwaardenversie.');return new URL('/voorwaarden/v'+release.version+'.html',root.location.origin).href;};
const allowed=['/','/ranking/','/osc/','/ohc/','/supercup/','/profiel/','/xp/','/meldingen/','/spelerbeheer/','/season-management/','/privacy/','/osc-spelers/'];
function safeNext(raw,origin){
 try{const u=new URL(raw||'/',origin);if(u.origin===origin&&!u.username&&!u.password&&allowed.includes(u.pathname))return u.pathname+u.search+u.hash;}catch{}
 return '/';
}
async function current(db){
 const {data,error}=await db.from('optsch_terms_releases').select('version,acceptance_version,effective_on,summary').order('release_id',{ascending:false}).limit(1).single();
 if(error)throw error;
 if(!validVersion(data?.version)||!validVersion(data?.acceptance_version))throw Error('De actuele algemene voorwaarden konden niet worden bepaald.');
 return data;
}
async function accepted(db,release){
 release=release||await current(db);
 const {data,error}=await db.from('optsch_terms_acceptances').select('version,accepted_at').eq('version',release.acceptance_version).maybeSingle();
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
async function accept(db,shown){
 const release=await current(db);
 if(!shown||release.version!==shown.version||release.acceptance_version!==shown.acceptance_version)throw Error('De voorwaarden zijn gewijzigd. Vernieuw de pagina en bekijk de actuele versie.');
 const existing=await accepted(db,release);if(existing)return existing;
 const {error}=await db.from('optsch_terms_acceptances').insert({version:release.acceptance_version});
 if(error&&error.code!=='23505')throw error;
 const row=await accepted(db,release);if(!row)throw Error('Akkoord is niet opgeslagen.');return row;
}
function renderRelease(release,link,notice){
 if(link)link.href=termsUrl(release);
 if(notice)notice.textContent='Versie '+release.version+' · geldig vanaf '+new Date(release.effective_on+'T12:00:00').toLocaleDateString('nl-NL')+'. '+release.summary;
}
const api={enabled,termsUrl,safeNext,current,accepted,require:requireTerms,accept,renderRelease};
root.OPTSCHTerms=api;
if(typeof module!=='undefined')module.exports=api;
})(globalThis);

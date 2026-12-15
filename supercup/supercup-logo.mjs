const base='./assets/season-logos/';
export function jubileeEligible(edition){return [2029,2034].includes(Number(edition?.year));}
export function cupLogo(edition){
 const year=Number(edition?.year);
 const n=year-2024;
 if(!Number.isInteger(year)||n<2||n>11)return {url:base+'supercup-logo.png',alt:'OPTSCH Supercup'};
 const jubilee=jubileeEligible(edition)&&edition.logo_variant==='jubileum';
 return {url:base+'supercup-season-'+n+(jubilee?'-jubileum':'')+'.png',alt:'OPTSCH Supercup · '+(jubilee?'Jubileumseizoen ':'Seizoen ')+n};
}
export function canChangeCupLogo(edition,manager){return manager===true&&jubileeEligible(edition)&&!edition.archived_at;}

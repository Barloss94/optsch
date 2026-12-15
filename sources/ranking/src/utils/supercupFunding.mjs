// Reserve once per season; not a new entry charge and not a manual expense.
export function rankingSupercupFunding(rules = {}) {
 const cents=value=>{const n=Number(value??0);return Number.isFinite(n)&&n>=0?Math.round(n*100):0;};
 const fixed=cents(rules?.supercup_contribution);
 const perPeriod=cents(rules?.supercup_period_contribution);
 const shipping=cents(rules?.supercup_shipping_cost);
 const count=Array.isArray(rules?.periods)?rules.periods.length:0;
 if(Array.isArray(rules?.supercup_source_contributions)){
  const sources=rules.supercup_source_contributions.map(x=>({key:x.key,label:x.label,contribution:cents(x.contribution)/100}));
  const total=sources.reduce((sum,x)=>sum+cents(x.contribution),0);
  return {fixed:fixed/100,perPeriod:perPeriod/100,count,total:total/100,shipping:shipping/100,totalDeduction:(total+shipping)/100,sources};
 }
 return {fixed:fixed/100,perPeriod:perPeriod/100,count,total:(fixed+perPeriod*count)/100,shipping:shipping/100,totalDeduction:(fixed+perPeriod*count+shipping)/100};
}

// Fixed prizes are reserved once, separately from actual trophy/plate invoices.
export function rankingTitleAwards(rules = {}) {
 const cents=value=>{const n=Number(value??0);return Number.isFinite(n)&&n>=0?Math.round(n*100):0;};
 const count=Array.isArray(rules?.periods)?rules.periods.length:0;
 const perPeriod=cents(rules?.period_champion_prize);
 const podium=[0,1,2].map(i=>cents(rules?.season_podium_prizes?.[i]));
 const periodTotal=count*perPeriod,podiumTotal=podium.reduce((a,b)=>a+b,0);
 return {count,perPeriod:perPeriod/100,periodTotal:periodTotal/100,podium:podium.map(x=>x/100),podiumTotal:podiumTotal/100,total:(periodTotal+podiumTotal)/100};
}

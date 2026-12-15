// Reserve once per season; not a new entry charge and not a manual expense.
export function rankingSupercupFunding(rules = {}) {
 const cents=value=>{const n=Number(value??0);return Number.isFinite(n)&&n>=0?Math.round(n*100):0;};
 const fixed=cents(rules?.supercup_contribution);
 const perPeriod=cents(rules?.supercup_period_contribution);
 const shipping=cents(rules?.supercup_shipping_cost);
 const count=Array.isArray(rules?.periods)?rules.periods.length:0;
 return {fixed:fixed/100,perPeriod:perPeriod/100,count,total:(fixed+perPeriod*count)/100,shipping:shipping/100,totalDeduction:(fixed+perPeriod*count+shipping)/100};
}

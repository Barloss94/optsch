import '../../../../password-rules.js';
const rules=globalThis.OPTSCHPasswordRules;
export const passwordAuthError=rules.authError;
export const validatePassword=(password,confirmation,current=null)=>rules.validate(password,confirmation,current);
export default function PasswordRequirements({password,confirmation=null,current=null,id='password-requirements'}){
 return <div id={id} style={{display:'grid',gap:6,padding:'12px 14px',border:'1px solid #444',borderRadius:10,background:'rgba(255,255,255,.025)',fontSize:13,width:'100%',boxSizing:'border-box'}}>
 <strong>Wachtwoordvereisten</strong>
 <ul aria-live="polite" style={{listStyle:'none',padding:0,margin:0,display:'grid',gap:5}}>
 {rules.checks(password,confirmation,current).map(rule=><li key={rule.id} aria-label={rule.label+': '+(rule.ok?'Voldaan':'Nog niet voldaan')} style={{display:'flex',gap:8,alignItems:'flex-start',color:rule.ok?'#86e5a5':'#b8b8b8'}}><span aria-hidden="true" style={{minWidth:16,fontWeight:800,textAlign:'center'}}>{rule.ok?'✓':'○'}</span><span>{rule.label}</span></li>)}
 </ul>
 </div>;
}

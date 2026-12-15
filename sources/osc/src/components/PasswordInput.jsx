import {forwardRef,useState,useEffect} from 'react';
import '../../../../password-visibility.css';
const PasswordInput=forwardRef(function PasswordInput({value,disabled,...props},ref){
 const [visible,setVisible]=useState(false);
 useEffect(()=>{if(!value)setVisible(false);},[value]);
 useEffect(()=>{const hide=()=>setVisible(false);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',hide);return()=>{window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',hide);};},[]);
 const label=visible?'Wachtwoord verbergen':'Wachtwoord tonen';
 return <span className="password-field">
 <input {...props} ref={ref} value={value} disabled={disabled} type={visible?'text':'password'} />
 <button type="button" className="password-toggle" aria-label={label} aria-pressed={visible} title={label} disabled={disabled} onClick={()=>setVisible(v=>!v)}>
 <svg className="password-eye-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
 <svg className="password-eye-closed" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.8 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7a15 15 0 0 1-3 3.6M6.2 6.2A18 18 0 0 0 2 12s3.6 7 10 7a11 11 0 0 0 4.1-.8"/></svg>
 </button></span>;
});
export default PasswordInput;

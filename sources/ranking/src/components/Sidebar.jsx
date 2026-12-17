import { useState } from 'react';
import { formatEuro } from '../utils/formatters';

export default function Sidebar({
  paymentsEnabled = false, view, setView, rounds, periodRankings = [], isAdmin, canManageUsers = false,
  canSubmitResults = false, showMyRounds, grossFinalPot, totalFinalExpenses,
  finalPot, registrationNotificationCount, onAddRound, children, xpSeason=false
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const overview = view === 'overview';
  const personal = showMyRounds ? [
    ['my-rounds','🎟','Mijn rondes','Bekijk je aanmeldingen en komende toernooien.'],
    ['my-stats','📊','Mijn statistieken','Je eigen resultaten en prestaties.']
  ] : [];
  const competition = [
    ['total','🏆','Algemene stand','Het klassement van het volledige seizoen.'],
    ['schedule','📅','Toernooischema','Alle speeldata en geplande rondes.'],
    ['rounds','♠','Rondeuitslagen','Bekijk de uitslagen per voorronde.'],
    ['general-stats','📈','Algemene statistieken','Prestaties en cijfers van het seizoen.'],
    ['finalists','👥','Finalisten / reserves','Kwalificatie en wachtlijst voor de finale.'],
    ['final','🎯','Finale','Finale-informatie, stacks en uitslag.'],
    ['info','ℹ','Informatie','Spelregels en praktische informatie.']
  ];
  const management = [
    ...(canSubmitResults ? [['delegated-results','📝','Rankinguitslag toevoegen','Voer een voorrondeuitslag in.']] : []),
    ...(isAdmin ? [
      ['players','👤','Spelerbeheer','Spelers toevoegen en beheren.'],
      xpSeason ? ['pot','♤','XP-potten','Opbouw en verdeling van XP.'] : ['pot','♤','Vereffeningen finale','Opbouw, inkomsten en uitgaven.'],
      ...(paymentsEnabled ? [['payments','💳','Openstaande vereffeningen','Bekijk openstaande bedragen en afhandelingen.']] : []),
      ['aliases','🏷','Aliasbeheer','Beheer alternatieve spelersnamen.'],
      ...(canManageUsers ? [['users','👥','Gebruikersbeheer','Accounts en registraties'+(registrationNotificationCount>0?' · '+registrationNotificationCount+' nieuw':'')+'.']] : []),
      ['audit','📋','Auditlog','Bekijk geregistreerde wijzigingen.'],
      ['settings','⚙','Instellingen','Finale- en Rankingbeheer.']
    ] : [])
  ];
  const periodItems=periodRankings.map(p=>['period-'+p.number,'🏆','Periode '+p.number,'Bekijk de afzonderlijke periodestand · beste '+p.best+' van '+p.rounds.length+'.']);
  const groups = [['Jouw Ranking',personal],['Competitie',competition],['Rankingperiodes',periodItems],['Beheer',management]].filter(([,items])=>items.length);
  const selectView = (next) => {
    setView(next);setMenuOpen(false);
    if(next!=='overview')requestAnimationFrame(()=>document.getElementById('ranking-content')?.scrollIntoView({block:'start'}));
  };
  const nav = (items) => items.map(([id,icon,label,description])=>(
    <button key={id} type="button" className={'ranking-nav-card'+(view===id?' is-current':'')} onClick={()=>selectView(id)} aria-current={view===id?'page':undefined}>
      <span className="ranking-nav-icon" aria-hidden="true">{icon}</span>
      <span className="ranking-nav-label">{label}</span>
      {overview && <span className="ranking-nav-description">{description}</span>}
      {overview && <span className="ranking-nav-action">Open onderdeel <span aria-hidden="true">→</span></span>}
    </button>
  ));
  return (
    <nav className={'ranking-navigation'+(overview?' is-overview':'')} aria-label="Rankingonderdelen">
      {!overview && <div className="ranking-navigation-bar">
        <button type="button" className="ranking-back" onClick={()=>selectView('overview')}>← Rankingoverzicht</button>
        <button type="button" className="ranking-back" aria-expanded={menuOpen} aria-controls="ranking-quick-nav" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?'Sluit menu':'☰ Onderdelen'}</button>
      </div>}
      {(overview||menuOpen) && <div id="ranking-quick-nav">
        {groups.map(([label,items])=><section className="ranking-nav-group" key={label}>
          <div className="ranking-section-heading"><p className="ranking-eyebrow">{label}</p></div>
          <div className="ranking-nav-grid">{nav(items)}</div>
        </section>)}
        {overview && isAdmin && !xpSeason && <div className="ranking-admin-summary">
          <div><p className="ranking-eyebrow">Bruto finalepot</p><strong>{formatEuro(grossFinalPot)}</strong></div>
          <div><p className="ranking-eyebrow">Finale-uitgaven</p><strong>{formatEuro(totalFinalExpenses)}</strong></div>
          <div><p className="ranking-eyebrow">Netto finalepot</p><strong>{formatEuro(finalPot)}</strong></div>
          <button type="button" onClick={onAddRound}>+ Nieuwe ronde</button>
        </div>}
        {overview && isAdmin && xpSeason && <button type="button" onClick={onAddRound}>+ Nieuwe ronde</button>}
      </div>}
      {(view==='rounds'||view.startsWith('round-')) && <div className="ranking-round-picker">
        <label htmlFor="ranking-round-choice">Kies een ronde</label>
        <select id="ranking-round-choice" value={view.startsWith('round-')?view:''} onChange={e=>selectView(e.target.value||'rounds')}>
          <option value="">Selecteer een ronde</option>
          {rounds.map(r=><option key={r.id} value={'round-'+r.round_number}>Ronde {r.round_number}{r.special_name?' · '+r.special_name:r.double_points?' · Dubbele punten':''}</option>)}
        </select>
        {isAdmin && <button type="button" onClick={onAddRound}>+ Nieuwe ronde</button>}
      </div>}
    </nav>
  );
}

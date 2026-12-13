import LoginBox from './LoginBox';
import { rankingDisplayLogo } from '../utils/seasonLogo.mjs';

// Vite discovers only uploaded assets, so missing artwork never produces broken images.
const seasonLogos = import.meta.glob('../assets/season-logos/*.png', { eager: true, query: '?url', import: 'default' });

export default function AppHeader({
  user, profile, profileLoading, profileError, onRetryProfile, isAdmin,
  season, seasons = [], onSelectSeason, finaleLocked, onToggleFinaleLock,
  onUndoDecline, undoDisabled, onExport, onReset
}) {
  const logo = rankingDisplayLogo(season, seasonLogos);
  return (
    <header className="ranking-portal-header">
      <div className="ranking-brand-row">
        <div className="ranking-wordmark">{logo ? <img className="ranking-season-brand-logo" src={logo.url} alt={logo.alt} width="66" height="66"/> : <span className="ranking-mark" aria-hidden="true">O</span>}<div><strong>OPTSCH</strong><small>POKERCOMPETITIES</small></div></div>
        <div className="ranking-session"><LoginBox user={user} profile={profile} profileLoading={profileLoading} profileError={profileError} onRetryProfile={onRetryProfile}/></div>
      </div>
      <div className="ranking-hero">
        <div>
          <p className="ranking-eyebrow">Jouw competities · Ranking</p>
          <h1>OPTSCH <span>Ranking</span></h1>
          <p>Bekijk de stand, speelkalender, rondeuitslagen en jouw prestaties.</p>
        </div>
        {logo && <figure className="ranking-logo-figure"><img className="ranking-season-hero-logo" src={logo.url} alt={logo.alt} width="260" height="260"/>{logo.preview && <figcaption>Logo volgend seizoen (2027)</figcaption>}</figure>}
        <div className="ranking-season-picker">
          <label htmlFor="ranking-season">Seizoen</label>
          <select id="ranking-season" aria-label="Selecteer Rankingseizoen" value={season?.id || ''} onChange={event=>onSelectSeason?.(event.target.value)}>
            {!seasons.length && <option value="">Nog geen seizoen</option>}
            {seasons.map(item=><option key={item.id} value={item.id}>{item.year}{item.is_active?' · Actief':' · Archief'}</option>)}
          </select>
        </div>
      </div>
      {isAdmin && <details className="ranking-header-actions">
        <summary>Beheeracties</summary>
        <div>
          <button onClick={onToggleFinaleLock}>{finaleLocked?'🔒 Deelnemerslijst gelockt':'🔓 Deelnemerslijst open'}</button>
          <button onClick={onUndoDecline} disabled={undoDisabled}>Afmelding ongedaan maken</button>
          <button onClick={onExport}>Download afbeelding</button>
          <button onClick={onReset} className="ranking-danger">Reset</button>
        </div>
      </details>}
    </header>
  );
}

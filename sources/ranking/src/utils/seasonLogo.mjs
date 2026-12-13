// Ranking season 1 was 2025; keep historical artwork separate and never use a future season as fallback.
export function rankingSeasonLogo(season, assets = {}) {
  const year = Number(season?.year);
  if (!Number.isInteger(year) || year < 2027 || year > 2035) return null;
  const number = year - 2024;
  const prefix = '../assets/season-logos/ranking-season-' + number;
  const regular = assets[prefix + '.png'];
  const jubilee = [5, 10].includes(number) && season?.variable_rules?.ranking_logo_variant === 'jubileum'
    ? assets[prefix + '-jubileum.png'] : null;
  const url = jubilee || regular;
  return url ? { url, number, alt: 'OPTSCH Ranking · ' + (jubilee ? 'Jubileumseizoen ' : 'Seizoen ') + number } : null;
}

export function rankingJubileeEligible(season) {
  return [2029, 2034].includes(Number(season?.year));
}

export function rankingLogoRules(season, variant) {
  if (!rankingJubileeEligible(season) || season.is_active !== true || !['normal', 'jubileum'].includes(variant)) {
    throw new Error('Logo-uitvoering kan alleen in een actief jubileumseizoen worden aangepast.');
  }
  return {...(season.variable_rules ?? {}), ranking_logo_variant: variant};
}

// A season-independent emblem is the fallback for historic or not-yet-configured seasons.
// While the generic PNG has not been uploaded, the next-season emblem is explicitly labelled.
export function rankingDisplayLogo(season, assets = {}) {
  const exact = rankingSeasonLogo(season, assets);
  if (exact) return exact;
  const generic = assets['../assets/season-logos/ranking-logo.png'];
  if (generic) return {url: generic, number: null, alt: 'OPTSCH Ranking'};
  if (!season || Number(season.year) < 2027) {
    const next = rankingSeasonLogo({year: 2027}, assets);
    if (next) return {...next, preview: true, alt: 'OPTSCH Ranking – logo volgend seizoen (2027)'};
  }
  return null;
}

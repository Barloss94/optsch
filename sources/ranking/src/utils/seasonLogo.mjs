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

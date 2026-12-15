export default function InfoView({profile,currentPlayer,season,isAdmin=false,isTechnicalAdmin=false,canSubmitResults=false,paymentsEnabled=false}) {
 const year=Number(season?.year);
 const current=year===2027;
 const limit=Number(season?.best_results_count)||20;
 const role=profile?.role||'viewer';
 const player=role==='player'||role==='admin';
 const card={background:'#181818',border:'1px solid #333',borderRadius:12,padding:16};
 const section=(title,body)=><section style={card}><h3 style={{marginTop:0}}>{title}</h3>{body}</section>;
 return <>
  <h2>Informatie Ranking {year||''}</h2>
  <div style={{display:'grid',gap:12,lineHeight:1.6}}>
   {section('Algemene ranking',<><p>De algemene stand toont de rankingpunten per ronde. De beste {current?24:limit} resultaten per speler tellen mee voor het seizoenklassement.</p>{current&&<p>Bij gelijke punten gaat het hoogste gemiddelde (meetellende punten gedeeld door alle deelnames) voor. Daarna volgen het aantal periodekampioenschappen, de meeste eerste plaatsen, tweede plaatsen, enzovoort. Bij volledige gelijkstand beslist een officiële loting.</p>}</>)}
   {current&&section('Rankingperiodes',<><p>Het seizoen bestaat uit vier periodes van acht rondes. Per periode tellen de beste zes resultaten mee. Bij gelijke periodepunten gaat de speler met de minste deelnames voor, gevolgd door de meeste eerste plaatsen, tweede plaatsen, enzovoort. Bij volledige gelijkstand beslist een loting.</p><p>Een periodekampioenschap geeft recht op een directe finaleplaats volgens de kwalificatieregels. Elke periodetitel levert 2.000 extra startfiches op voor de finale, maar geen extra punten in de seizoenstand.</p></>)}
   {section('Rondes en Team Events',<p>Normale rondes gebruiken de reguliere rankingpuntentelling. Bij een Team Event vormen de individuele scores van beide spelers samen de teamscore. De rankingpunten van het duo worden aan beide spelers toegekend. Het Team Event telt één keer mee voor de seizoenstand.</p>)}
   {section('Finale',current?<><p>Vier plaatsen zijn gereserveerd voor periodekampioenen. Voor de overige in aanmerking komende spelers geldt de 50%-regel. Het totale aantal finaleplaatsen wordt afgerond op het dichtstbijzijnde veelvoud van negen, met maximaal 27 finalisten en maximaal vijf reserves. Dubbele periodetickets worden aan de algemene stand toegevoegd.</p><p>Bekijk de actuele kwalificatie en reservelijst via Finalisten / reserves. Bij afmelding kan een reserve doorschuiven.</p></>:<p>Via Finalisten / reserves zie je de kwalificatie voor de finale van deze editie. De finale-pagina toont de startstacks en de uiteindelijke uitslag.</p>)}
   {player&&section('Jouw spelersprofiel',<><p>{currentPlayer?'Je account is gekoppeld aan '+(currentPlayer.public_display_name||currentPlayer.preferred_name||currentPlayer.name||'jouw speler')+'.':'Je account is nog niet aan een speler gekoppeld. Vraag zo nodig een koppeling aan via je centrale spelersprofiel.'}</p><p>Via Mijn statistieken bekijk je je eigen prestaties. In je centrale OPTSCH-profiel beheer je je naamweergave en meldingsvoorkeuren.{paymentsEnabled?' Indien beschikbaar kun je via Mijn rondes je inschrijvingen bekijken.':''}</p></>)}
   {(isAdmin||canSubmitResults)&&section('Uitslagen beheren',<p>Open de betreffende ronde om binnen je toegewezen rechten uitslagen in te voeren of te importeren. Controleer het deelnemersaantal en de eindposities voordat je de uitslag opslaat.</p>)}
   {isAdmin&&section('Rankingbeheer',<p>Gebruik de beheeronderdelen voor rondes, spelers, finale en vereffeningen. Seizoensinstellingen worden centraal beheerd; de vastgelegde regels van de editie blijven leidend.</p>)}
   {isTechnicalAdmin&&section('Gebruikersbeheer',<p>Beheer accounts, spelerskoppelingen en toegangsrechten via het centrale OPTSCH-beheer.</p>)}
  </div>
 </>;
}

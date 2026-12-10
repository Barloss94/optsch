# OPTSCH — centrale applicatie

Een gezamenlijke ingang voor **OPTSCH Ranking**, **OSC** en de **OPTSCH Heads-Up Cup (OHC)**. Alle drie gebruiken hetzelfde Supabase-project (Ranking) en delen authenticatie. Cashgame blijft vooralsnog een afzonderlijke hostapp.

## Eerste integratiefase

- Eén OPTSCH-site met centrale aanmelding, rolgebaseerd overzicht en seizoensarchieven.
- Alle bestaande functies van Ranking, OSC en OHC worden binnen dezelfde GitHub Pages-site ondergebracht.
- De apps delen hetzelfde domein en dezelfde Supabase-authenticatie.
- De bestaande repositories en websites blijven ongemoeid; het nieuwe platform bouwt vastgepinde versies van hun broncode.
- Rollen en RLS blijven in Supabase gescheiden. Nieuwe bezoekers krijgen geen beheer- of spelersfuncties zonder goedkeuring.
- De geïntegreerde modules zijn nog zelfstandige frontends; gedeelde kalender, volledig centraal rollenbeheer en één React-navigatie blijven vervolgstappen. Dit is dus bewust een veilige eerste integratiefase.

## Lokale bronopzet
De portal is statische HTML/JS/CSS. GitHub Actions bouwt de Ranking- en OSC-Reactmodules vanuit de bestaande bronrepos en kopieert de originele OHC-webapp. De release wordt gepubliceerd via GitHub Pages onder `/optsch/`.

Zie `.github/workflows/deploy.yml` voor de vastgepinde bronrevisies en bouwcontroles.

## GitHub Pages activeren (eenmalig)

Deze nieuwe repository heeft nog geen Pages-site. De GitHub Actions-token kan die niet zelf aanmaken (`Resource not accessible by integration`). Een repositorybeheerder moet éénmaal:

1. Open **Settings → Pages** voor `Barloss94/optsch`.
2. Selecteer bij **Build and deployment → Source**: **GitHub Actions**.
3. Open **Actions → Deploy centrale OPTSCH-app → Run workflow** om de reeds geteste site te publiceren.

De verwachte URL na succesvolle publicatie is `https://barloss94.github.io/optsch/`.

Totdat Pages geactiveerd is staat de samengestelde website ook als het GitHub Actions-artifact `optsch-website` in de build-run. De bestaande drie sites blijven bereikbaar.

## Openstaande integratiepunten

- Een echt gemeenschappelijk React-scherm en uniforme instellingen, naast de nu gedeelde site/navigatie/authenticatie.
- OSC-spelersschermen buiten het OSC-beheer, met juiste RLS en uitsluitend publieke data.
- Universeel weergaveformaat voor namen en Pokerrrr2-ID's.
- Centrale goedkeurings- en rolbeheermodule (de bestaande Ranking-beheerschermen blijven voorlopig in gebruik).
- Eén Ranking/OSC-kalendergenerator en de nog niet afgeronde beschikbaarheidslogica.
- Audit op alle onderliggende Ranking-RLS voordat de losse sites definitief uitgefaseerd worden.

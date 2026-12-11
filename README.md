# OPTSCH — centrale applicatie

Een gezamenlijke ingang voor **OPTSCH Ranking**, **OSC** en de **OPTSCH Heads-Up Cup (OHC)**. Alle drie gebruiken hetzelfde Supabase-project (Ranking) en delen authenticatie. Cashgame blijft vooralsnog een afzonderlijke hostapp.

## Eerste integratiefase

- Eén OPTSCH-site met centrale aanmelding, rolgebaseerd overzicht en seizoensarchieven.
- Alle bestaande functies van Ranking, OSC en OHC worden binnen dezelfde GitHub Pages-site ondergebracht.
- De apps delen hetzelfde domein en dezelfde Supabase-authenticatie.
- De bestaande repositories zijn historische back-ups. De volledige broncode staat in deze centrale repository.
- Rollen en RLS blijven in Supabase gescheiden. Nieuwe bezoekers krijgen geen beheer- of spelersfuncties zonder goedkeuring.
- De geïntegreerde modules zijn nog zelfstandige frontends; gedeelde kalender, volledig centraal rollenbeheer en één React-navigatie blijven vervolgstappen. Dit is dus bewust een veilige eerste integratiefase.

## Lokale bronopzet
De portal is statische HTML/JS/CSS. GitHub Actions bouwt de Ranking- en OSC-Reactmodules vanuit de lokale mappen sources/ranking en sources/osc en kopieert sources/ohc. De release wordt gepubliceerd via GitHub Pages. De modules gebruiken relatieve assetpaden en werken daardoor zowel op `/optsch/` als op een eigen hoofddomein.

Zie `.github/workflows/deploy.yml` voor de lokale bouwcontroles. Pas competitiecode uitsluitend aan in deze centrale repository.

## GitHub Pages en gezamenlijke publicatie

GitHub Pages is geactiveerd. Voor de **volledige** gecombineerde app is de deploymentbron **GitHub Actions** nodig (niet 'Deploy from a branch'): 

1. Open **Settings → Pages** voor `Barloss94/optsch`.
2. Selecteer bij **Build and deployment → Source**: **GitHub Actions**.
3. Open **Actions → Deploy centrale OPTSCH-app → Run workflow** om de reeds geteste site te publiceren.

De URL na succesvolle publicatie is `https://barloss94.github.io/optsch/`.

Totdat Pages geactiveerd is staat de samengestelde website ook als het GitHub Actions-artifact `optsch-website` in de build-run. De bestaande drie sites blijven bereikbaar.

## Openstaande integratiepunten

- Een echt gemeenschappelijk React-scherm en uniforme instellingen, naast de nu gedeelde site/navigatie/authenticatie.
- OSC-spelersschermen buiten het OSC-beheer, met juiste RLS en uitsluitend publieke data.
- Universeel weergaveformaat voor namen en Pokerrrr2-ID's.
- Centrale goedkeurings- en rolbeheermodule (de bestaande Ranking-beheerschermen blijven voorlopig in gebruik).
- Eén Ranking/OSC-kalendergenerator en de nog niet afgeronde beschikbaarheidslogica.
- Audit op alle onderliggende Ranking-RLS voordat de losse sites definitief uitgefaseerd worden.


## Eigen domein optsch.eu

De website is voorbereid voor het hoofddomein `https://optsch.eu/`. In tegenstelling tot het oorspronkelijke GitHub Pages-projectpad hebben Ranking en OSC relatieve Vite-assetpaden, en wijst de gedeelde navigatie automatisch naar het correcte hoofdniveau. De OHC en Supercup gebruiken al relatieve bestandsverwijzingen.

**Eenmalige DNS- en Pages-koppeling (vereist beheerder in Strato en GitHub):**

1. GitHub: `Barloss94/optsch → Settings → Pages → Custom domain` instellen op `optsch.eu` (zonder https://).
2. Strato: in `Domeinen → Domeinbeheer → optsch.eu → DNS` het hoofddomein `@` naar de vier GitHub Pages A-adressen richten (185.199.108.153 t/m 185.199.111.153).
3. Optioneel: `www` als CNAME naar `barloss94.github.io` voor omleiding naar `optsch.eu`.
4. Laat `poker-test.optsch.eu` en bestaande subdomein-, MX-, TXT- en nameserverinstellingen ongemoeid.
5. Als DNS en het GitHub-certificaat klaar zijn: `Enforce HTTPS` activeren, testen met `https://optsch.eu/`, `/ranking/`, `/osc/`, `/ohc/`, `/supercup/?jaar=2026`.

De GitHub Pages-website is een GitHub Actions-deployment: alleen het aanmaken van een `CNAME`-bestand zet het aangepaste domein **niet** automatisch in GitHub Pages.

## Centrale broncode

- `sources/ranking/`: volledige Ranking-broncode inclusief JSON-export en evaluatie.
- `sources/osc/`: volledige OSC-broncode.
- `sources/ohc/`: volledige OHC-broncode inclusief assets en tests.
- De portal, Supercup, profiel, meldingen, seizoensbeheer en overige centrale onderdelen blijven in hun bestaande mappen.
- De oude repositories zijn geen build-afhankelijkheden; de oude workflows in `sources/` zijn niet actief.
- Alle verdere ontwikkeling en publicatie gebeurt uitsluitend vanuit `Barloss94/optsch`.

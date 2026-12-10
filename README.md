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

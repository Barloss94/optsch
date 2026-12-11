import {createClient} from "npm:@supabase/supabase-js@2.108.1";
const SCHEMA={
  "sections": [
    "Algemene ervaring",
    "Planning en organisatie",
    "Puntensysteem en competitie",
    "Team Event",
    "Communicatie",
    "Kwalificatie en voorbereiding",
    "Finalelocatie en verzorging",
    "Toernooistructuur",
    "Finalebeleving",
    "Vooruitblik naar 2027"
  ],
  "questions": [
    {
      "id": "q1",
      "section": 0,
      "label": "Hoe tevreden ben je over het Ranking-seizoen 2026?",
      "type": "single",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "values": [
            "1 – Zeer ontevreden"
          ],
          "label": "Wat heeft ervoor gezorgd dat je zo ontevreden bent over het afgelopen seizoen?",
          "id": "q1f1"
        },
        {
          "values": [
            "5 – Zeer tevreden"
          ],
          "label": "Wat heeft het afgelopen seizoen voor jou zo geslaagd gemaakt?",
          "id": "q1f2"
        }
      ]
    },
    {
      "id": "q2",
      "section": 0,
      "label": "Hoe heeft jouw motivatie om deel te nemen zich gedurende het seizoen ontwikkeld?",
      "type": "single",
      "options": [
        "Sterk toegenomen",
        "Enigszins toegenomen",
        "Gelijk gebleven",
        "Enigszins afgenomen",
        "Sterk afgenomen",
        "Mijn motivatie wisselde gedurende het seizoen",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "values": [
            "Sterk toegenomen"
          ],
          "label": "Wat heeft ervoor gezorgd dat je steeds gemotiveerder werd?",
          "id": "q2f1"
        },
        {
          "values": [
            "Enigszins afgenomen",
            "Sterk afgenomen",
            "Mijn motivatie wisselde gedurende het seizoen"
          ],
          "label": "Welke factoren hebben ervoor gezorgd dat je motivatie afnam of wisselde?",
          "id": "q2f2"
        }
      ]
    },
    {
      "id": "q3",
      "section": 0,
      "label": "Wat zijn voor jou de belangrijkste redenen om aan de Ranking deel te nemen?",
      "type": "multi",
      "options": [
        "Gezelligheid",
        "Competitie met andere spelers",
        "Kwalificatie voor de Ranking Finale",
        "Mijn positie op de ranglijst verbeteren",
        "Mijn pokervaardigheden verbeteren",
        "Ontspanning en plezier",
        "De prijzen",
        "De spanning van een seizoenlange competitie",
        "Anders",
        "Geen mening / niet van toepassing"
      ],
      "max": 3,
      "follow": [
        {
          "values": [
            "Anders"
          ],
          "label": "Wil je toelichten wat je met ‘Anders’ bedoelt?",
          "id": "q3f1"
        }
      ],
      "exclusive": [
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q4",
      "section": 0,
      "label": "Welke factoren zorgen ervoor dat je niet vaker deelneemt aan de Ranking?",
      "type": "multi",
      "options": [
        "Privéomstandigheden",
        "Werk",
        "Speeldagen",
        "Aanvangstijden",
        "Andere activiteiten",
        "De toernooivorm",
        "Mijn positie op de ranglijst",
        "Verminderde motivatie",
        "Ik neem al zo vaak deel als ik wil",
        "Anders",
        "Geen mening / niet van toepassing"
      ],
      "exclusive": [
        "Ik neem al zo vaak deel als ik wil",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "values": [
            "Speeldagen",
            "Aanvangstijden"
          ],
          "label": "Welke speeldagen of aanvangstijden zouden jou beter uitkomen?",
          "id": "q4f1"
        },
        {
          "values": [
            "Mijn positie op de ranglijst"
          ],
          "label": "Op welke manier heeft jouw positie op de ranglijst invloed op je motivatie?",
          "id": "q4f2"
        },
        {
          "values": [
            "Anders"
          ],
          "label": "Wil je toelichten wat je met ‘Anders’ bedoelt?",
          "id": "q4f3"
        }
      ]
    },
    {
      "id": "q5",
      "section": 1,
      "label": "Wat vond je van het aantal voorrondes in seizoen 2026?",
      "type": "single",
      "options": [
        "Veel te weinig",
        "Iets te weinig",
        "Precies goed",
        "Iets te veel",
        "Veel te veel",
        "Geen mening / niet van toepassing"
      ],
      "info": "Er werden 37 Ranking-voorrondes georganiseerd."
    },
    {
      "id": "q6",
      "section": 1,
      "label": "Hoe tevreden ben je over de spreiding van de voorrondes over de verschillende weekdagen?",
      "type": "single",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "info": "De voorrondes werden verspreid over alle zeven weekdagen."
    },
    {
      "id": "q7",
      "section": 1,
      "label": "Hoe ervaar je de frequentie waarmee de voorrondes werden georganiseerd?",
      "type": "single",
      "options": [
        "Veel te weinig",
        "Iets te weinig",
        "Precies goed",
        "Iets te vaak",
        "Veel te vaak",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q8",
      "section": 1,
      "label": "Wat vond je van de aanvangstijden van de voorrondes?",
      "type": "single",
      "options": [
        "Veel te vroeg",
        "Iets te vroeg",
        "Precies goed",
        "Iets te laat",
        "Veel te laat",
        "Geen mening / niet van toepassing"
      ],
      "info": "De in de Ranking geregistreerde aanvangstijden waren 19:00 en 20:00 uur."
    },
    {
      "id": "q9",
      "section": 1,
      "label": "Wat vond je van de totale lengte van het Ranking-seizoen?",
      "type": "single",
      "options": [
        "Veel te kort",
        "Iets te kort",
        "Precies goed",
        "Iets te lang",
        "Veel te lang",
        "Geen mening / niet van toepassing"
      ],
      "info": "De eerste voorronde was op 8 april, de laatste op 22 november. De finale was op 28 november 2026."
    },
    {
      "id": "q10",
      "section": 1,
      "label": "Hoe tevreden ben je over de organisatie van de voorrondes?",
      "type": "single",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q11",
      "section": 1,
      "label": "Wat zou je willen behouden of verbeteren aan de planning en organisatie van de voorrondes?",
      "type": "text"
    },
    {
      "id": "q12",
      "section": 2,
      "label": "Hoe eerlijk vind je het puntensysteem dat in seizoen 2026 werd gebruikt?",
      "type": "single",
      "options": [
        "1 – Zeer oneerlijk",
        "2 – Oneerlijk",
        "3 – Neutraal",
        "4 – Eerlijk",
        "5 – Zeer eerlijk",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "values": [
            "1 – Zeer oneerlijk"
          ],
          "label": "Welke onderdelen ervaar je als oneerlijk en waarom?",
          "id": "q12f1"
        },
        {
          "values": [
            "5 – Zeer eerlijk"
          ],
          "label": "Wat maakt het huidige puntensysteem volgens jou eerlijk?",
          "id": "q12f2"
        }
      ]
    },
    {
      "id": "q13",
      "section": 2,
      "label": "Hoe beoordeel je de balans tussen goede prestaties en regelmatige deelname?",
      "type": "single",
      "options": [
        "Regelmatige deelname wordt veel te zwaar beloond",
        "Regelmatige deelname wordt iets te zwaar beloond",
        "De balans is goed",
        "Goede prestaties worden iets te zwaar beloond",
        "Goede prestaties worden veel te zwaar beloond",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q14",
      "section": 2,
      "label": "Wat vond je van het aantal resultaten dat meetelde voor de eindstand?",
      "type": "single",
      "options": [
        "Veel te weinig",
        "Iets te weinig",
        "Precies goed",
        "Iets te veel",
        "Veel te veel",
        "Geen mening / niet van toepassing"
      ],
      "info": "Van de 37 voorrondes telden de 20 beste resultaten mee voor het eindklassement."
    },
    {
      "id": "q15",
      "section": 2,
      "label": "Hoe heb je de voorrondes met dubbele punten ervaren?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "info": "In de database staan acht voorrondes met dubbele punten geregistreerd.",
      "follow": [
        {
          "values": [
            "1 – Zeer negatief"
          ],
          "label": "Welk nadeel ervaar je bij voorrondes met dubbele punten?",
          "id": "q15f1"
        },
        {
          "values": [
            "5 – Zeer positief"
          ],
          "label": "Welke meerwaarde hebben voorrondes met dubbele punten voor jou?",
          "id": "q15f2"
        }
      ]
    },
    {
      "id": "q16",
      "section": 2,
      "label": "In hoeverre vind je dat spelers die minder vaak kunnen deelnemen voldoende kansen hebben binnen de Ranking?",
      "type": "single",
      "options": [
        "Ruim onvoldoende",
        "Onvoldoende",
        "Neutraal",
        "Voldoende",
        "Ruim voldoende",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q17",
      "section": 2,
      "label": "Hoe ervaar je de onderlinge competitie gedurende het Ranking-seizoen?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q18",
      "section": 2,
      "label": "Welke sterke punten of verbeterpunten zie je binnen het puntensysteem en de competitieve opzet van de Ranking?",
      "type": "text"
    },
    {
      "id": "q19",
      "section": 3,
      "label": "Heb je deelgenomen aan het Team Event in 2026?",
      "type": "single",
      "options": [
        "Ja",
        "Nee"
      ],
      "follow": [
        {
          "values": [
            "Nee"
          ],
          "label": "Wat was voor jou de belangrijkste reden om niet deel te nemen?",
          "id": "q19f1"
        }
      ]
    },
    {
      "id": "q20",
      "section": 3,
      "label": "Hoe heb je het Team Event in zijn geheel ervaren?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "gate": [
        "q19",
        "Ja"
      ],
      "follow": [
        {
          "values": [
            "1 – Zeer negatief"
          ],
          "label": "Wat viel je het meest tegen aan het Team Event?",
          "id": "q20f1"
        },
        {
          "values": [
            "5 – Zeer positief"
          ],
          "label": "Wat maakte het Team Event voor jou zo geslaagd?",
          "id": "q20f2"
        }
      ]
    },
    {
      "id": "q21",
      "section": 3,
      "label": "Wat vond je van de opzet waarbij beide teamleden in afzonderlijke toernooien speelden?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "gate": [
        "q19",
        "Ja"
      ],
      "info": "Een team bestond uit twee spelers. De spelers speelden in Toernooi A en B; hun prestaties bepaalden samen de teamscore."
    },
    {
      "id": "q22",
      "section": 3,
      "label": "Hoe beoordeel je het puntensysteem waarmee de gezamenlijke teamscore werd bepaald?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "gate": [
        "q19",
        "Ja"
      ],
      "info": "De laatste speler kreeg 1 punt, iedere positie hoger 1 punt extra. De top zes kreeg respectievelijk 6, 5, 4, 3, 2 en 1 bonuspunt. De teamscore was de som van beide scores."
    },
    {
      "id": "q23",
      "section": 3,
      "label": "In hoeverre gaf het spelen in een team jou een andere spelbeleving?",
      "type": "single",
      "options": [
        "Veel minder leuk",
        "Minder leuk",
        "Geen verschil",
        "Leuker",
        "Veel leuker",
        "Geen mening / niet van toepassing"
      ],
      "gate": [
        "q19",
        "Ja"
      ]
    },
    {
      "id": "q24",
      "section": 3,
      "label": "Zou je in de toekomst vaker aan een Team Event willen deelnemen?",
      "type": "single",
      "options": [
        "Ja, meerdere keren per seizoen",
        "Ja, één keer per seizoen is voldoende",
        "Misschien",
        "Nee",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q25",
      "section": 3,
      "label": "Heb je ideeën of suggesties om het Team Event verder te verbeteren?",
      "type": "text"
    },
    {
      "id": "q26",
      "section": 4,
      "label": "Hoe tevreden ben je over de communicatie rondom de Ranking?",
      "type": "single",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q27",
      "section": 4,
      "label": "Hoe beoordeel je de volgende onderdelen van de communicatie?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Tijdigheid van aankondigingen",
        "Duidelijkheid van aankondigingen",
        "Uitleg van regels en afspraken",
        "Uitleg van wijzigingen",
        "Verslagen en terugblikken",
        "Informatie over belangrijke momenten"
      ]
    },
    {
      "id": "q28",
      "section": 4,
      "label": "Vind je dat spelers voldoende worden meegenomen in beslissingen rondom de Ranking?",
      "type": "single",
      "options": [
        "Ruim onvoldoende",
        "Onvoldoende",
        "Neutraal",
        "Voldoende",
        "Ruim voldoende",
        "Geen mening / niet van toepassing"
      ]
    },
    {
      "id": "q29",
      "section": 4,
      "label": "Wat waardeer je aan de communicatie en wat zou volgens jou beter kunnen?",
      "type": "text"
    },
    {
      "id": "q62",
      "section": 4,
      "label": "Hoe sta je tegenover het centraal beschikbaar stellen van alle Ranking-informatie op een website, in plaats van alle informatie afzonderlijk via WhatsApp te ontvangen?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "info": "De Rankingwebsite is uitsluitend toegankelijk voor spelers die zich hebben geregistreerd en met hun eigen account zijn ingelogd. Na registratie is inloggen dus nodig om de informatie te bekijken. Denk aan de planning, uitslagen, standen, regels, statistieken en informatie over de finale. Deze vraag gaat over deze manier van informatie aanbieden, niet over een beoordeling van de nieuwe website. Voor deze anonieme enquête hoef je je niet te registreren of in te loggen.",
      "follow": [
        {
          "id": "q62f1",
          "values": [
            "1 – Zeer negatief",
            "2 – Negatief"
          ],
          "label": "Welke nadelen of bezwaren zie je bij een centrale website?"
        },
        {
          "id": "q62f2",
          "values": [
            "5 – Zeer positief"
          ],
          "label": "Welke meerwaarde zou een centrale website voor jou hebben?"
        }
      ]
    },
    {
      "id": "q63",
      "section": 4,
      "label": "Op welke manier ontvang je het liefst informatie over de Ranking?",
      "type": "single",
      "options": [
        "Alles via WhatsApp",
        "Website als centrale plek, met belangrijke meldingen via WhatsApp",
        "Website als centrale plek, met alleen een WhatsApp-melding bij nieuwe informatie",
        "Alles via de website, zonder WhatsApp-meldingen",
        "Geen voorkeur",
        "Anders"
      ],
      "follow": [
        {
          "id": "q63f1",
          "values": [
            "Anders"
          ],
          "label": "Welke manier van communiceren heeft jouw voorkeur?"
        }
      ]
    },
    {
      "id": "q64",
      "section": 4,
      "label": "Welke informatie wil je op ieder gewenst moment op een centrale website kunnen terugvinden?",
      "type": "multi",
      "options": [
        "Toernooiplanning en inschrijfinformatie",
        "Uitslagen van voorrondes",
        "Actuele Ranking-stand",
        "Persoonlijke statistieken",
        "Regels en puntensysteem",
        "Informatie over bijzondere evenementen",
        "Kwalificatie en informatie over de finale",
        "Verslagen en terugblikken",
        "Geen behoefte aan een website",
        "Anders",
        "Geen mening / niet van toepassing"
      ],
      "exclusive": [
        "Geen behoefte aan een website",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "id": "q64f1",
          "values": [
            "Anders"
          ],
          "label": "Welke andere informatie zou je op de website willen vinden?"
        }
      ]
    },
    {
      "id": "q65",
      "section": 4,
      "label": "Welke informatie wil je ook via WhatsApp blijven ontvangen wanneer deze op de website beschikbaar is?",
      "type": "multi",
      "options": [
        "Aankondigingen en inschrijfmomenten",
        "Herinneringen aan toernooien",
        "Uitslagen en standen",
        "Belangrijke wijzigingen in planning of regels",
        "Informatie over de finale",
        "Verslagen en terugblikken",
        "Alleen dringende of belangrijke meldingen",
        "Geen WhatsApp-berichten nodig",
        "Anders",
        "Geen mening / niet van toepassing"
      ],
      "exclusive": [
        "Alleen dringende of belangrijke meldingen",
        "Geen WhatsApp-berichten nodig",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "id": "q65f1",
          "values": [
            "Anders"
          ],
          "label": "Welke andere informatie wil je via WhatsApp blijven ontvangen?"
        }
      ]
    },
    {
      "id": "q66",
      "section": 4,
      "label": "Hoe waarschijnlijk is het dat je zelf regelmatig de Ranking-website zou raadplegen voor actuele informatie?",
      "type": "single",
      "options": [
        "Zeer onwaarschijnlijk",
        "Onwaarschijnlijk",
        "Neutraal",
        "Waarschijnlijk",
        "Zeer waarschijnlijk",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "id": "q66f1",
          "values": [
            "Zeer onwaarschijnlijk",
            "Onwaarschijnlijk"
          ],
          "label": "Wat zou je ervan weerhouden om de website zelf te raadplegen?"
        }
      ],
      "info": "Houd er bij je antwoord rekening mee dat je een account moet registreren en ingelogd moet zijn om de Rankingwebsite te raadplegen."
    },
    {
      "id": "q30",
      "section": 5,
      "label": "Hoe eerlijk vind je de manier waarop spelers zich in 2026 konden kwalificeren voor de Ranking Finale?",
      "type": "single",
      "options": [
        "1 – Zeer oneerlijk",
        "2 – Oneerlijk",
        "3 – Neutraal",
        "4 – Eerlijk",
        "5 – Zeer eerlijk",
        "Geen mening / niet van toepassing"
      ],
      "info": "De kwalificatie werd bepaald door de eindstand van de Ranking. Bij afmeldingen konden spelers lager op de ranglijst doorschuiven.",
      "follow": [
        {
          "values": [
            "1 – Zeer oneerlijk"
          ],
          "label": "Wat vind je oneerlijk aan de kwalificatiemethode?",
          "id": "q30f1"
        },
        {
          "values": [
            "5 – Zeer eerlijk"
          ],
          "label": "Wat maakt de kwalificatiemethode volgens jou eerlijk?",
          "id": "q30f2"
        }
      ]
    },
    {
      "id": "q31",
      "section": 5,
      "label": "Wat vind je van het aantal beschikbare finaleplaatsen?",
      "type": "single",
      "options": [
        "Veel te weinig",
        "Iets te weinig",
        "Precies goed",
        "Iets te veel",
        "Veel te veel",
        "Geen mening / niet van toepassing"
      ],
      "info": "Maximaal 27 plaatsen; uiteindelijk speelden 26 finalisten aan drie starttafels."
    },
    {
      "id": "q32",
      "section": 5,
      "label": "Wat vind je van het principe dat de behaalde Ranking-punten mede de startstack tijdens de finale bepalen?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "info": "Iedere finalist kreeg een basisstack van 20.000 chips. De overige chips werden naar verhouding van de behaalde Ranking-punten verdeeld."
    },
    {
      "id": "q33",
      "section": 5,
      "label": "Hoe beoordeel je de voorbereiding en communicatie rondom de Ranking Finale?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Tijdigheid van de informatie",
        "Duidelijkheid van de informatie",
        "Bekendmaking van de finalisten",
        "Bekendmaking van de startstacks",
        "Bekendmaking van de tafelverdeling",
        "De lotingsvideo",
        "De algemene aanloop naar de finale"
      ]
    },
    {
      "id": "q34",
      "section": 5,
      "label": "Heb je deelgenomen aan de Ranking Finale 2026?",
      "type": "single",
      "options": [
        "Ja",
        "Nee, ik was niet gekwalificeerd",
        "Nee, ik was wel gekwalificeerd"
      ],
      "follow": [
        {
          "values": [
            "Nee, ik was wel gekwalificeerd"
          ],
          "label": "Wat was de reden dat je uiteindelijk niet hebt deelgenomen?",
          "id": "q34f1"
        }
      ]
    },
    {
      "id": "q35",
      "section": 6,
      "label": "Hoe tevreden ben je over de finalelocatie in zijn geheel?",
      "type": "single",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "info": "De Ranking Finale vond plaats bij Café de Proeverij in Amersfoort.",
      "follow": [
        {
          "values": [
            "1 – Zeer ontevreden"
          ],
          "label": "Op welke punten voldeed de finalelocatie niet aan jouw verwachtingen?",
          "id": "q35f1"
        },
        {
          "values": [
            "5 – Zeer tevreden"
          ],
          "label": "Wat maakte deze locatie voor jou bijzonder geschikt?",
          "id": "q35f2"
        }
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q36",
      "section": 6,
      "label": "Hoe beoordeel je de volgende eigenschappen van de finalelocatie?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Geografische ligging",
        "Bereikbaarheid",
        "Parkeermogelijkheden",
        "Beschikbare speelruimte",
        "Zitcomfort",
        "Temperatuur en ventilatie",
        "Verlichting",
        "Sfeer en uitstraling",
        "Algemene faciliteiten"
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q67",
      "section": 6,
      "label": "Hoe ben je bij de Ranking Finale gekomen?",
      "type": "single",
      "options": [
        "Auto",
        "Fiets",
        "Openbaar vervoer",
        "Lopend",
        "Anders"
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q68",
      "section": 6,
      "label": "Was je zelf de bestuurder van de auto of ben je meegereden?",
      "type": "single",
      "options": [
        "Ik was zelf de bestuurder",
        "Ik ben meegereden"
      ],
      "gate": [
        "q67",
        "Auto"
      ]
    },
    {
      "id": "q69",
      "section": 6,
      "label": "Waar heb je je auto geparkeerd?",
      "type": "text",
      "info": "Noem de parkeergarage, het parkeerterrein, de straat of parkeerzone. Vermeld geen kenteken, huisnummer of andere persoonlijke gegevens.",
      "gate": [
        "q68",
        "Ik was zelf de bestuurder"
      ]
    },
    {
      "id": "q71",
      "section": 6,
      "label": "Wat voor type parkeerlocatie was dit?",
      "type": "single",
      "options": [
        "Parkeergarage",
        "Parkeerplaats",
        "P+R",
        "Straatparkeren",
        "Anders",
        "Weet ik niet"
      ],
      "gate": [
        "q68",
        "Ik was zelf de bestuurder"
      ]
    },
    {
      "id": "q76",
      "section": 6,
      "label": "Welk parkeertarief gold op de locatie waar je geparkeerd hebt?",
      "type": "single",
      "options": [
        "Gratis parkeren",
        "Tarief per uur",
        "Vast dagtarief",
        "Uurtarief met maximaal dagtarief",
        "Ander tarief",
        "Weet ik niet meer"
      ],
      "info": "Kies het tarief dat voor jouw parkeerperiode gold. Een dagtarief is een vast bedrag, ongeacht de parkeerduur binnen de geldigheidsperiode.",
      "gate": [
        "q68",
        "Ik was zelf de bestuurder"
      ]
    },
    {
      "id": "q77",
      "section": 6,
      "label": "Wat was het parkeertarief per uur?",
      "type": "currency",
      "info": "Vul uitsluitend de prijs voor één uur parkeren in euro's in, niet het totale betaalde bedrag. Bijvoorbeeld 3,00 voor € 3,00 per uur. Laat leeg als je het tarief niet meer weet.",
      "gate": [
        "q76",
        [
          "Tarief per uur",
          "Uurtarief met maximaal dagtarief"
        ]
      ]
    },
    {
      "id": "q78",
      "section": 6,
      "label": "Wat was het vaste parkeertarief per dag?",
      "type": "currency",
      "info": "Vul het vaste bedrag voor één dag parkeren in euro's in, ongeacht hoelang je geparkeerd stond. Bijvoorbeeld 12,50. Laat leeg als je het tarief niet meer weet.",
      "gate": [
        "q76",
        "Vast dagtarief"
      ]
    },
    {
      "id": "q79",
      "section": 6,
      "label": "Wat was het maximale parkeertarief per dag?",
      "type": "currency",
      "info": "Vul het maximumbedrag in euro's in dat voor één dag parkeren in rekening werd gebracht, bijvoorbeeld 20,00. Laat leeg als je het maximum niet meer weet.",
      "gate": [
        "q76",
        "Uurtarief met maximaal dagtarief"
      ]
    },
    {
      "id": "q70",
      "section": 6,
      "label": "Hoeveel heb je in totaal betaald aan parkeerkosten?",
      "type": "currency",
      "info": "Alleen als je het tarief niet kent of een ander tarief gold: vul het totale betaalde bedrag voor de volledige parkeerperiode in, niet de prijs per uur. Laat leeg als je het bedrag niet meer weet.",
      "gate": [
        "q76",
        [
          "Ander tarief",
          "Weet ik niet meer"
        ]
      ]
    },
    {
      "id": "q73",
      "section": 6,
      "label": "Hoe lang heb je gezocht naar een parkeerplek?",
      "type": "single",
      "options": [
        "Minder dan 5 minuten",
        "5 – 10 minuten",
        "10 – 15 minuten",
        "15 minuten of langer",
        "Weet ik niet meer"
      ],
      "info": "Kies bij precies 10 minuten de categorie 10–15 minuten en bij precies 15 minuten de categorie 15 minuten of langer.",
      "gate": [
        "q68",
        "Ik was zelf de bestuurder"
      ]
    },
    {
      "id": "q74",
      "section": 6,
      "label": "Wat was de loopafstand vanaf de parkeerlocatie tot de finalelocatie?",
      "type": "single",
      "options": [
        "Afstand in meters",
        "Looptijd in minuten",
        "Weet ik niet meer"
      ],
      "info": "Kies of je de enkele loopafstand in meters of de enkele looptijd in minuten wilt aangeven. Een schatting is voldoende.",
      "gate": [
        "q68",
        "Ik was zelf de bestuurder"
      ]
    },
    {
      "id": "q72",
      "section": 6,
      "label": "Wat was de enkele loopafstand in meters?",
      "type": "distance",
      "info": "Bijvoorbeeld 500 voor 500 meter. Een schatting is voldoende.",
      "gate": [
        "q74",
        "Afstand in meters"
      ]
    },
    {
      "id": "q75",
      "section": 6,
      "label": "Hoeveel minuten heb je ongeveer gelopen van de parkeerlocatie naar de finalelocatie?",
      "type": "duration",
      "info": "Vul de enkele looptijd in hele minuten in. Een schatting is voldoende.",
      "gate": [
        "q74",
        "Looptijd in minuten"
      ]
    },
    {
      "id": "q37",
      "section": 6,
      "label": "Hoe beoordeel je de verzorging tijdens de Ranking Finale?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Welkomstdrankje",
        "Kwaliteit van het avondeten",
        "Hoeveelheid avondeten",
        "Variatie van het avondeten",
        "Bediening",
        "Gastvrijheid"
      ],
      "info": "Alle finalisten kregen een welkomstdrankje en avondeten aangeboden.",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q38",
      "section": 6,
      "label": "Zou je volgend jaar opnieuw op dezelfde locatie willen spelen?",
      "type": "single",
      "options": [
        "Ja, zeker",
        "Waarschijnlijk wel",
        "Geen voorkeur",
        "Waarschijnlijk niet",
        "Zeker niet"
      ],
      "follow": [
        {
          "values": [
            "Waarschijnlijk niet",
            "Zeker niet"
          ],
          "label": "Aan welke voorwaarden zou een andere finalelocatie volgens jou moeten voldoen?",
          "id": "q38f1"
        }
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q39",
      "section": 6,
      "label": "Ken je een alternatieve locatie die geschikt zou kunnen zijn voor de Ranking Finale?",
      "type": "text",
      "info": "Bij voorkeur in de omgeving van Utrecht, Amersfoort en Nijkerk, om extra reistijd voor spelers van verder weg te beperken.",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q40",
      "section": 6,
      "label": "Wat moeten we behouden of verbeteren op het gebied van locatie en verzorging?",
      "type": "text",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q41",
      "section": 7,
      "label": "Wat vond je van de aanvangstijd van de Ranking Finale?",
      "type": "single",
      "options": [
        "Veel te vroeg",
        "Iets te vroeg",
        "Precies goed",
        "Iets te laat",
        "Veel te laat",
        "Geen mening / niet van toepassing"
      ],
      "info": "Aanwezig om 13:00 uur; geplande start om 13:30 uur.",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q42",
      "section": 7,
      "label": "Wat vond je van de hoogte van de startstacks in verhouding tot de startblinds?",
      "type": "single",
      "options": [
        "Veel te klein",
        "Iets te klein",
        "Precies goed",
        "Iets te groot",
        "Veel te groot",
        "Geen mening / niet van toepassing"
      ],
      "info": "26 spelers, 1.350.000 chips in totaal, gemiddeld circa 51.923 chips (260 big blinds), startblinds 100/200.",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q43",
      "section": 7,
      "label": "Wat vond je van de onderlinge verschillen in startstacks?",
      "type": "single",
      "options": [
        "Veel te klein",
        "Iets te klein",
        "Precies goed",
        "Iets te groot",
        "Veel te groot",
        "Geen mening / niet van toepassing"
      ],
      "info": "De startstack bestond uit 20.000 basischips plus een gedeelte op basis van de Ranking-punten.",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q44",
      "section": 7,
      "label": "Hoe heb je de blindstructuur in zijn geheel ervaren?",
      "type": "single",
      "options": [
        "1 – Zeer negatief",
        "2 – Negatief",
        "3 – Neutraal",
        "4 – Positief",
        "5 – Zeer positief",
        "Geen mening / niet van toepassing"
      ],
      "info": "Startblinds 100/200. De geplande levelduur was 30, later 25 en uiteindelijk 20 minuten.",
      "follow": [
        {
          "values": [
            "1 – Zeer negatief"
          ],
          "label": "Welke onderdelen van de blindstructuur vond je niet goed en wat zou je veranderen?",
          "id": "q44f1"
        },
        {
          "values": [
            "5 – Zeer positief"
          ],
          "label": "Welke eigenschappen van de blindstructuur moeten we behouden?",
          "id": "q44f2"
        }
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q45",
      "section": 7,
      "label": "Hoe ervaarde je de snelheid waarmee de blinds opliepen?",
      "type": "matrix",
      "options": [
        "Veel te langzaam",
        "Iets te langzaam",
        "Precies goed",
        "Iets te snel",
        "Veel te snel",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Beginfase",
        "Middenfase",
        "Eindfase",
        "Finaletafel (indien gespeeld)"
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q46",
      "section": 7,
      "label": "Hoe beoordeel je de volgende onderdelen van het tijdschema?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Levelduur beginfase (30 min.)",
        "Levelduur middenfase (25 min.)",
        "Levelduur eindfase (20 min.)",
        "Aantal pauzes",
        "Duur van de pauzes",
        "Timing van de pauzes",
        "Tijdstip dinerbreak",
        "Duur dinerbreak (gepland 60 min.)",
        "Finaletafelpauze (gepland 15 min.)"
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q47",
      "section": 7,
      "label": "Wat vond je van de totale duur van het finaletoernooi?",
      "type": "single",
      "options": [
        "Veel te kort",
        "Iets te kort",
        "Precies goed",
        "Iets te lang",
        "Veel te lang",
        "Geen mening / niet van toepassing"
      ],
      "info": "Het toernooi begon om 13:30 uur. Marian eindigde om 23:20 uur op de tweede plaats, waarmee de finale afgelopen was. De totale geregistreerde toernooiduur was 9 uur en 50 minuten, inclusief pauzes.",
      "follow": [
        {
          "values": [
            "Veel te kort",
            "Veel te lang"
          ],
          "label": "Wat zou volgens jou de ideale totale toernooiduur zijn, inclusief pauzes?",
          "id": "q47f1"
        }
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q48",
      "section": 7,
      "label": "Hoe tevreden ben je over de volgende organisatorische onderdelen van het toernooi?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Tafel- en stoelverdeling",
        "Speelmaterialen",
        "Toernooireglement",
        "Tafelwisselingen",
        "Verloop van het toernooi",
        "Informatie tijdens het toernooi"
      ],
      "info": "26 spelers aan drie starttafels; bij negen spelers werd de finaletafel gevormd.",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q49",
      "section": 7,
      "label": "Welke onderdelen van de toernooistructuur moeten we volgens jou behouden of aanpassen?",
      "type": "text",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q50",
      "section": 8,
      "label": "In hoeverre voelde de Ranking Finale voor jou als een bijzonder evenement?",
      "type": "single",
      "options": [
        "Helemaal niet bijzonder",
        "Enigszins bijzonder",
        "Redelijk bijzonder",
        "Bijzonder",
        "Zeer bijzonder",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "values": [
            "Helemaal niet bijzonder"
          ],
          "label": "Wat heb je gemist waardoor de finale onvoldoende bijzonder voelde?",
          "id": "q50f1"
        },
        {
          "values": [
            "Zeer bijzonder"
          ],
          "label": "Welke elementen maakten de finale voor jou zo bijzonder?",
          "id": "q50f2"
        }
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q51",
      "section": 8,
      "label": "Hoe beoordeel je de volgende onderdelen van de finaledag?",
      "type": "matrix",
      "options": [
        "1 – Zeer ontevreden",
        "2 – Ontevreden",
        "3 – Neutraal",
        "4 – Tevreden",
        "5 – Zeer tevreden",
        "Geen mening / niet van toepassing"
      ],
      "rows": [
        "Ontvangst",
        "Opening van de finale",
        "Aankleding en presentatie",
        "Sfeer tussen spelers",
        "Sportiviteit",
        "Organisatie gedurende de dag",
        "Bekers en onderscheidingen"
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q52",
      "section": 8,
      "label": "Wat was voor jou het hoogtepunt van de Ranking Finale?",
      "type": "text",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q53",
      "section": 8,
      "label": "Wat heb je tijdens de Ranking Finale gemist?",
      "type": "text",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q54",
      "section": 8,
      "label": "Welke verandering zou volgens jou de grootste verbetering opleveren voor de volgende Ranking Finale?",
      "type": "text",
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q55",
      "section": 8,
      "label": "Welk rapportcijfer geef je de Ranking Finale 2026 in zijn geheel?",
      "type": "single",
      "options": [
        "1",
        "2",
        "3",
        "4",
        "5",
        "6",
        "7",
        "8",
        "9",
        "10",
        "Geen mening / niet van toepassing"
      ],
      "gate": [
        "q34",
        "Ja"
      ]
    },
    {
      "id": "q56",
      "section": 9,
      "label": "Ben je van plan om in 2027 opnieuw deel te nemen aan de Ranking?",
      "type": "single",
      "options": [
        "Ja, zeker",
        "Waarschijnlijk wel",
        "Ik twijfel nog",
        "Waarschijnlijk niet",
        "Zeker niet"
      ],
      "follow": [
        {
          "values": [
            "Ik twijfel nog",
            "Waarschijnlijk niet",
            "Zeker niet"
          ],
          "label": "Wat zou ervoor kunnen zorgen dat je volgend seizoen toch (weer) deelneemt?",
          "id": "q56f1"
        }
      ]
    },
    {
      "id": "q57",
      "section": 9,
      "label": "Op welke gebieden zou OPTSCH Ranking zich volgens jou vooral moeten verbeteren?",
      "type": "multi",
      "options": [
        "Planning van de voorrondes",
        "Organisatie van de voorrondes",
        "Toernooistructuren",
        "Puntensysteem",
        "Onderlinge competitie",
        "Bijzondere evenementen",
        "Communicatie",
        "Sfeer en sportiviteit",
        "Kwalificatie voor de finale",
        "Organisatie van de finale",
        "Beleving van de finale",
        "Geen verbeterpunten",
        "Anders",
        "Geen mening / niet van toepassing"
      ],
      "max": 3,
      "exclusive": [
        "Geen verbeterpunten",
        "Geen mening / niet van toepassing"
      ],
      "follow": [
        {
          "values": [
            "Anders"
          ],
          "label": "Wil je toelichten wat je met ‘Anders’ bedoelt?",
          "id": "q57f1"
        }
      ]
    },
    {
      "id": "q58",
      "section": 9,
      "label": "Welke onderdelen van de Ranking moeten volgens jou absoluut behouden blijven?",
      "type": "text"
    },
    {
      "id": "q59",
      "section": 9,
      "label": "Als je één verandering zou mogen doorvoeren voor het volgende Ranking-seizoen, welke zou dat dan zijn?",
      "type": "text"
    },
    {
      "id": "q60",
      "section": 9,
      "label": "Heb je nog andere opmerkingen, ideeën of suggesties die je met de organisatie wilt delen?",
      "type": "text"
    },
    {
      "id": "q61",
      "section": 9,
      "label": "Welk rapportcijfer geef je het Ranking-seizoen 2026 in zijn geheel?",
      "type": "single",
      "options": [
        "1",
        "2",
        "3",
        "4",
        "5",
        "6",
        "7",
        "8",
        "9",
        "10",
        "Geen mening / niet van toepassing"
      ]
    }
  ]
} as any;
const Q=SCHEMA.questions as any[];
// The reference population follows the survey season, not the current active ranking.
const SURVEY_KEY="ranking_2026";
const SURVEY_YEAR=Number(SURVEY_KEY.split("_")[1]);
const url=Deno.env.get("SUPABASE_URL")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, pub=Deno.env.get("SUPABASE_ANON_KEY")!;
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const reply=(body:any,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const phase=async()=>{const {data,error}=await db.from("ranking_evaluation_settings").select("phase").eq("survey_key",SURVEY_KEY).single();if(error)throw error;return data.phase;};
async function admin(req:Request){const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");if(!token)return false;const client=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}});const {data:{user},error}=await client.auth.getUser(token);if(error||!user)return false;const r=await db.from("profiles").select("role").eq("id",user.id).maybeSingle();return !r.error&&r.data?.role==="admin";}
const present=(v:any)=>typeof v==="string"?v.trim().length>0:Array.isArray(v)?v.length>0:false;
const gate=(q:any,a:any):boolean=>!!q&&(!q.gate||((Array.isArray(q.gate[1])?q.gate[1].includes(a[q.gate[0]]):a[q.gate[0]]===q.gate[1])&&gate(Q.find(x=>x.id===q.gate[0]),a)));
const numericType=(t:string)=>t==="currency"||t==="distance"||t==="duration";
const numericValue=(v:any,t:string):number|null=>{if(typeof v!=="string")return null;const s=v.trim();const pattern=t==="currency"?/^\d{1,6}(?:[.,]\d{1,2})?$/:/^\d{1,6}$/;return pattern.test(s)&&(t!=="duration"||Number(s)<=1440)?Number(s.replace(",",".")):null;};
const follow=(f:any,v:any)=>(Array.isArray(v)?v:[v]).some(x=>f.values.includes(x));
function validate(a:any){
 if(!a||typeof a!=="object"||Array.isArray(a))throw Error("Ongeldige antwoorden.");
 const clean:Record<string,any>={}; const allowed=new Set<string>();
 for(const q of Q){
  if(!gate(q,a))continue;
  allowed.add(q.id);const v=a[q.id];
  if(q.type==="text"){
    if(v!==undefined&&(typeof v!=="string"||v.length>2000))throw Error("Ongeldige toelichting bij vraag "+(Q.indexOf(q)+1));
    if(present(v))clean[q.id]=v.trim();
  }else if(numericType(q.type)){
    if(v!==undefined&&(typeof v!=="string"||(v.trim()!==""&&numericValue(v,q.type)===null)))throw Error("Controleer het getal bij vraag "+(Q.indexOf(q)+1));
    if(typeof v==="string"&&v.trim()!=="")clean[q.id]=q.type==="currency"?numericValue(v,q.type)!.toFixed(2):String(numericValue(v,q.type));
  }else if(q.type==="single"){
    if(typeof v!=="string"||!q.options.includes(v))throw Error("Controleer vraag "+(Q.indexOf(q)+1));
    clean[q.id]=v;
  }else if(q.type==="multi"){
    if(!Array.isArray(v)||v.length<1||v.length>(q.max||q.options.length)||new Set(v).size!==v.length||v.some(x=>!q.options.includes(x))||v.length>1&&v.some(x=>(q.exclusive||[]).includes(x)))throw Error("Controleer de keuzes bij vraag "+(Q.indexOf(q)+1));
    clean[q.id]=v;
  }else if(q.type==="matrix"){
    if(!Array.isArray(v)||v.length!==q.rows.length||v.some(x=>!q.options.includes(x)))throw Error("Controleer alle beoordelingen bij vraag "+(Q.indexOf(q)+1));
    clean[q.id]=v;
  }
  for(const f of q.follow||[]){
    if(!follow(f,v))continue;allowed.add(f.id);const t=a[f.id];
    if(t!==undefined&&(typeof t!=="string"||t.length>2000))throw Error("Ongeldige aanvullende toelichting.");
    if(present(t))clean[f.id]=t.trim();
  }
 }
 if(Object.keys(a).some(k=>!allowed.has(k)))throw Error("De inzending bevat onbekende of overgeslagen vragen.");
 return clean;
}
function secureText(v:string){return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").trim();}
function aggregate(rows:any[],group:string,test:boolean){
 const selected=group==="finalists"?rows.filter(r=>r.q34==="Ja"):group==="nonfinalists"?rows.filter(r=>r.q34!=="Ja"):group==="team"?rows.filter(r=>r.q19==="Ja"):group==="nonteam"?rows.filter(r=>r.q19==="Nee"):rows;
 const isAll=group==="all", rest=group==="all"?[]:rows.filter(r=>!selected.includes(r));
 const min=test?1:5;
 if(selected.length<min||(!isAll&&rest.length<min))return {suppressed:true,questions:[]};
 const list:any[]=[];
 function result(q:any,id:string,label:string,kind:string,read:(r:any)=>any,options?:string[]){
  const vals=selected.map(read).filter(present);
  const complement=rest.map(read).filter(present).length;
  if(vals.length<min||(!isAll&&complement<min)){list.push({id,label,section:q.section,type:kind,suppressed:true});return;}
  if(numericType(kind)){
   const amounts=vals.map(v=>numericValue(v,kind)).filter((x:any)=>x!==null).sort((a:any,b:any)=>a-b) as number[];
   const otherAmounts=rest.map(read).map(v=>numericValue(v,kind)).filter((x:any)=>x!==null).length;
   if(amounts.length<min||(!isAll&&otherAmounts<min)){list.push({id,label,section:q.section,type:kind,suppressed:true});return;}
   const n=amounts.length,avg=amounts.reduce((a,b)=>a+b,0)/n,median=(amounts[Math.floor((n-1)/2)]+amounts[Math.floor(n/2)])/2;
   const bands:[string,(x:number)=>boolean][]=kind==="currency"&&id==="q77"?[["€ 0 t/m € 1 per uur",x=>x<=1],["Meer dan € 1 t/m € 2 per uur",x=>x>1&&x<=2],["Meer dan € 2 t/m € 3 per uur",x=>x>2&&x<=3],["Meer dan € 3 t/m € 5 per uur",x=>x>3&&x<=5],["Meer dan € 5 per uur",x=>x>5]]:kind==="currency"?[["€ 0",x=>x===0],["Meer dan € 0 t/m € 5",x=>x>0&&x<=5],["Meer dan € 5 t/m € 10",x=>x>5&&x<=10],["Meer dan € 10 t/m € 20",x=>x>10&&x<=20],["Meer dan € 20",x=>x>20]]:kind==="duration"?[["0–4 minuten",x=>x<5],["5–9 minuten",x=>x>=5&&x<10],["10–14 minuten",x=>x>=10&&x<15],["15–29 minuten",x=>x>=15&&x<30],["30 minuten of langer",x=>x>=30]]:[["0–250 meter",x=>x<=250],["251–500 meter",x=>x>250&&x<=500],["501–1.000 meter",x=>x>500&&x<=1000],["1.001–2.000 meter",x=>x>1000&&x<=2000],["Meer dan 2.000 meter",x=>x>2000]];
   list.push({id,label,section:q.section,type:kind,count:n,average:Math.round(avg*100)/100,median:Math.round(median*100)/100,unit:kind==="currency"?(id==="q77"?"EUR/uur":["q78","q79"].includes(id)?"EUR/dag":"EUR"):kind==="duration"?"min":"m",counts:bands.map(([option,match])=>({option,count:amounts.filter(match).length}))});return;
  }
  if(kind==="text"){if(!isAll)return;const comments=vals.map((v:string)=>secureText(v)).filter(Boolean).sort((a:string,b:string)=>a.localeCompare(b,"nl"));list.push({id,label,section:q.section,type:kind,count:comments.length,comments});return;}
  const counts=(options||[]).map(option=>({option,count:vals.filter(v=>Array.isArray(v)?v.includes(option):v===option).length}));
  const numeric=vals.filter(v=>id!=="q73"&&typeof v==="string"&&/^\d+(?:\s*–|$)/.test(v)).map(v=>Number(v.match(/^\d+/)[0]));
  const average=numeric.length>=min?Math.round(numeric.reduce((a,b)=>a+b,0)/numeric.length*100)/100:null;
  list.push({id,label,section:q.section,type:kind,count:vals.length,counts,average});
 }
 const WALK_METERS_PER_MINUTE=80;
 const walkValue=(r:any,kind:string)=>{
  if(r.q34!=="Ja"||r.q67!=="Auto"||r.q68!=="Ik was zelf de bestuurder")return null;
  if(kind==="distance"&&(r.q74==="Afstand in meters"||r.q74===undefined))return numericValue(r.q72,"distance");
  if(kind==="duration"&&r.q74==="Looptijd in minuten")return numericValue(r.q75,"duration");
  return null;
 };
 // Do not expose a small unit subgroup through subtraction from a combined total.
 const smallUnit=(rs:any[])=>{const a=rs.filter(r=>walkValue(r,"distance")!==null).length,b=rs.filter(r=>walkValue(r,"duration")!==null).length;return a>0&&b>0&&(a<min||b<min);};
 const hideUnitDetails=smallUnit(selected)||(!isAll&&smallUnit(rest));
 for(const q of Q){
  if(q.id==="q72"||q.id==="q75"){
   if(hideUnitDetails)list.push({id:q.id,label:q.label,section:q.section,type:q.type,suppressed:true});
   else result(q,q.id,q.label,q.type,r=>{const v=walkValue(r,q.type);return v===null?undefined:String(v);});
   continue;
  }
  if(q.type==="matrix"){q.rows.forEach((row:string,i:number)=>result(q,q.id+"."+i,q.label+" – "+row,"single",r=>r[q.id]?.[i],q.options));}
  else if(q.type!=="text"||isAll)result(q,q.id,q.label,q.type,r=>(q.id==="q70"&&r.q76===undefined)||gate(q,r)?r[q.id]:undefined,q.options);
  if(isAll)for(const f of q.follow||[])result(q,f.id,f.label,"text",r=>r[f.id]);
 }
 const combinedQ={section:6};
 result(combinedQ,"qwalkCombined","Gecombineerde geschatte enkele loopafstand en looptijd","distance",r=>{
  const meters=walkValue(r,"distance"),minutes=walkValue(r,"duration");
  return meters!==null?String(meters):minutes!==null?String(minutes*WALK_METERS_PER_MINUTE):undefined;
 });
 const combined=list.find(x=>x.id==="qwalkCombined");
 if(combined&&!combined.suppressed){
  combined.estimated=true;combined.metersPerMinute=WALK_METERS_PER_MINUTE;
  combined.averageMinutes=Math.round(combined.average/WALK_METERS_PER_MINUTE*100)/100;
  combined.medianMinutes=Math.round(combined.median/WALK_METERS_PER_MINUTE*100)/100;
 }
 // Keep the derived result in the parking section, immediately after the unit questions.
 const ci=list.findIndex(x=>x.id==="qwalkCombined"),wi=list.findIndex(x=>x.id==="q75");
 if(ci>=0&&wi>=0){const item=list.splice(ci,1)[0];list.splice(wi+1,0,item);}
 return {suppressed:false,count:selected.length,questions:list};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 try{
  const action=new URL(req.url).searchParams.get("action")||"status";
  if(action==="status"&&req.method==="GET")return reply({phase:await phase()});
  if(action==="submit"&&req.method==="POST"){
   const raw=await req.text();if(new TextEncoder().encode(raw).length>100000)return reply({error:"Inzending te groot."},413);
   let body:any;try{body=JSON.parse(raw);}catch{return reply({error:"Ongeldige inzending."},400);}
   if(body?.website)return reply({ok:true});
   let answers;try{answers=validate(body?.answers);}catch(e){return reply({error:(e as Error).message},400);}
   const {data,error}=await db.rpc("ranking_evaluation_submit",{p_answers:answers,p_test:false});if(error)throw error;if(!data)return reply({error:"De enquête is gesloten."},403);return reply({ok:true},201);
  }
  if(!await admin(req))return reply({error:"Geen beheerdersrechten."},403);
  if(action==="preview-status"&&req.method==="GET")return reply({phase:"open",preview:true});
  if(action==="preview-submit"&&req.method==="POST"){
    const raw=await req.text();if(new TextEncoder().encode(raw).length>100000)return reply({error:"Inzending te groot."},413);
    let answers;try{answers=validate(JSON.parse(raw)?.answers);}catch(e){return reply({error:(e as Error).message},400);}
    const {error}=await db.rpc("ranking_evaluation_submit",{p_answers:answers,p_test:true});if(error)throw error;return reply({ok:true,preview:true},201);
  }
  if(action==="admin-status"&&req.method==="GET"){
   const [real,test,population]=await Promise.all([db.from("ranking_evaluation_responses").select("id",{count:"exact",head:true}).eq("is_test",false),db.from("ranking_evaluation_responses").select("id",{count:"exact",head:true}).eq("is_test",true),db.rpc("ranking_evaluation_population",{p_year:SURVEY_YEAR})]);
   if(real.error||test.error)throw Error("Count failed");return reply({phase:await phase(),count:real.count,test_count:test.count,survey_year:SURVEY_YEAR,population:population.error?null:population.data});
  }
  if(action==="transition"&&req.method==="POST"){const body=await req.json();if(!["open","closed"].includes(body?.phase))return reply({error:"Ongeldige status."},400);const {data,error}=await db.rpc("ranking_evaluation_transition",{p_phase:body.phase});if(error)throw error;if(!data)return reply({error:"Deze statuswijziging is niet toegestaan."},409);return reply({ok:true,phase:await phase()});}
  if(action==="clear-tests"&&req.method==="POST"){const {error}=await db.from("ranking_evaluation_responses").delete().eq("is_test",true);if(error)throw error;return reply({ok:true});}
  if((action==="results"||action==="test-results")&&req.method==="GET"){
   const test=action==="test-results";if(!test&&await phase()!=="closed")return reply({error:"Echte resultaten zijn pas zichtbaar na definitieve sluiting."},403);
   const group=new URL(req.url).searchParams.get("group")||"all";if(!["all","finalists","nonfinalists","team","nonteam"].includes(group))return reply({error:"Ongeldige selectie."},400);
   const rows:any[]=[];for(let i=0;;i+=250){const {data,error}=await db.from("ranking_evaluation_responses").select("answers").eq("is_test",test).order("id").range(i,i+249);if(error)throw error;rows.push(...(data||[]).map(r=>r.answers));if((data||[]).length<250)break;}
   return reply({...aggregate(rows,group,test),group,test});
  }
  return reply({error:"Onbekende actie."},404);
 }catch{return reply({error:"Er is een technische fout opgetreden. Probeer het later opnieuw."},500);}
});
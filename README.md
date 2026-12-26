# Kokan

En svensk webbapp för poängregistrering i Kokan, individuellt eller i lag. Appen lagrar spelare, pågående spel, historik och inställningar lokalt. Webbservern levererar appfilerna. Export och import sker via en fil som användaren själv väljer att spara eller dela.

## På iPhone

1. Öppna den publicerade webbadressen i Safari.
2. Öppna sidmenyn och välj **Dela**. Tryck sedan på **Lägg till på hemskärmen**.
3. Slå på **Öppna som webbapp** om alternativet visas och tryck på **Lägg till**.
4. Öppna Kokan från hemskärmen medan telefonen har internet första gången så att appfilerna hinner sparas för offlineläge.

[Apples installationsguide](https://support.apple.com/sv-se/guide/iphone/iphea86e5236/ios)

För att flytta historiken mellan installationer, öppna **Inställningar → Exportera**. Välj **Dela fil** om telefonen erbjuder det, eller **Spara fil** och dela från Filer. Mottagaren sparar filen och väljer den via **Inställningar → Importera**. Webbläsaren kan ha separat lagring för Safari och den installerade webbappen. Använd export och import om tidigare spel saknas efter installationen.

## Lokalt

Kör från projektets rot:

```sh
python3 -m http.server 4175 --bind 127.0.0.1 --directory docs
```

Öppna [localhost:4175](http://127.0.0.1:4175/). Använd samma adress mellan besök för att behålla det lokala lagringsutrymmet. I produktion används HTTPS. Projektet har inga paketberoenden eller byggsteg.

## Spel och lagring

- En poängcell öppnar hela omgången. Vid lagspel visas de individuella handpoängen där. Inmatning sparas som ett utkast medan användaren arbetar. Giltiga uppgifter förs in i tabellen med **Registrera omgång** eller **Spara korrigering**.
- Under omgång 7 och 8 kan användaren markera försök innan omgången är avgjord. Markeringar från omgång 7 följer med till omgång 8 för samma spelare. Vid lyckad Kokan räknas övriga deklarerade försök som avbrutna. De ingår i antalet försök.
- En korrigering av omgång 7 som kräver en ny registrering av omgång 8 bevarar tidigare inmatning som utkast. En lyckad Kokan i omgång 7 avslutar spelet före omgång 8.
- Poäng, slutresultat och statistik räknas från registrerade omgångar. Vinstprocenten är vinster delat med avslutade spel inklusive oavgjorda. Snittet räknas på registrerade handpoäng i avslutade spel. När en omgång har en vinnare i lagspel räknas den för båda lagkamraterna, även vid lyckad Kokan. Själva försöket räknas för den spelare som gjorde det.
- Spelare och spel identifieras med UUID. Befintliga ID:n behålls vid import. Spelare med samma namn men olika ID:n är separata poster. Exporten innehåller hela spelarregistret och registrerad historik för avslutade spel.
- Lagringen använder nyckeln `kokan.data` i webbläsarens localStorage. Rensning av webbplatsdata kan ta bort historiken. Exporten kan sparas som säkerhetskopia.

## Underhåll

| Fil | Ansvar |
| --- | --- |
| `docs/rules.mjs` | Validering av omgångar, poäng, slutresultat och spelarstatistik |
| `docs/storage.mjs` | Lagringsformat, spelar-ID:n, export och import |
| `docs/app.mjs` | Gränssnitt, omgångsutkast och appens användarflöden |
| `docs/style.css` | Mobil layout, färglägen och tryckytor |
| `docs/sw.js` | Versionshanterad offlinecache för appfiler |
| `scripts/icon.swift` | Originalillustrationen för appikonen och PNG-generering på macOS |

Handpoäng lagras som decimala strängar och räknas med BigInt, vilket bevarar exaktheten för stora värden. Resultat och lagpoäng beräknas vid läsning från omgångarna. En framtida ändring av datamodellen behöver en migrering från tidigare versioner före första skrivning. Cacheversionen och lagringsversionen är oberoende.

### Tester

Kör regel- och lagringstesterna med Node.js 24:

```sh
node --test tests/*.test.mjs
```

För webbläsartester, starta Chrome i en temporär profil med en lokal CDP-port. Kör därefter `node tests/browser.mjs`. Använd miljövariabeln `KOKAN_CHROME_DEBUG` om CDP-adressen avviker från `http://127.0.0.1:9225`. Testet använder en egen webbläsarkontext, en egen lokal testserver och syntetiska speldata.

### Publicera en ny version

1. Kör testerna.
2. Bumpa cacheversionen i `docs/sw.js` när appfiler ändras. Lägg till nya filer i dess resurslista.
3. Publicera GitHub Pages från `main` och katalogen `/docs`. Katalogen innehåller `.nojekyll` och alla appfiler. Koden använder relativa sökvägar för att fungera under repots webbadress.
4. Kontrollera att HTTPS-sidan öppnas, att manifest och ikoner laddar och att appen fungerar när nätet kopplas bort. Välj **Uppdatera Kokan** när knappen visas, eller stäng alla appfönster för att låta nästa version ta över.

[GitHubs publiceringsguide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

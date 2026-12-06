# Scout panchina — Volley 2001 Garlasco

Web app per segnare dalla panchina i tocchi della squadra (battuta, ricezione, attacco, muri punto, errori) e avere in tempo reale V−P, cambio palla, break point, rotazioni e tabellino in stile DataVolley. Funziona senza rete dopo la prima apertura.

## Installazione su iPad / iPhone
1. Apri il sito in **Safari** (con rete).
2. Tocca **Condividi → Aggiungi alla schermata Home**.
3. Apri l'app dall'icona sulla Home. Da qui in poi funziona anche in modalità aereo.

I dati restano solo su quel dispositivo, e l'app installata ha una memoria separata da Safari. Esporta il JSON a fine set o a fine partita ("Rosa e partite → Scarica JSON").

## Foglio gara (dalla v1.4)
Nella stessa app c'è il foglio gara (`foglio/`): report sugli avversari con PDF, Campionato, Matchup. Dallo scout: "Foglio gara" in alto; dal foglio: "← Scout".
- Sullo stesso dispositivo lo scout trova da solo i piani del matchup (Rosa e partite → Piano avversario).
- I fogli stanno nella memoria dell'app: "Esporta tutto" fa una copia completa (fogli, difese base, Campionato) che si reimporta con "Importa".
- Sorgenti in `foglio/src/`; `python3 foglio/build.py` ricostruisce `foglio/index.html` (librerie PDF locali in `foglio/lib/`, uso senza rete). `python3 foglio/build.py --claude` produce la versione per claude.ai.

## Tabellino post gara (dalla v1.6)
Il tabellino stile DataVolley costruito dal .dvw della partita (`tabellino/`), con le colonne di efficienza d'attacco e i colori per la squadra. Dallo scout: "Post gara" in alto; dal tabellino: "◀ SCOUT".
- "Carica .dvw": il foglio A4 si prepara da solo e resta aperto alla volta successiva. Su iPad il .dvw si sceglie dai file (niente filtro sull'estensione).
- Colori automatici: efficienza d'attacco con fasce fisse (<15, 15–20, 20–25, 25–30, ≥30); ricezione, battuta, muri, attacco per fase, riepilogo e "Nostri err." con i quinti del girone. Tocca un numero per cambiarne il colore; tocca "Battuta", "Ricezione"… per colorare tutto il totale squadra.
- "Aggiorna girone": cartella "scout campionato" (su Mac) per ricalcolare i quinti; doppioni e scout incompleti esclusi.
- "Scarica PDF": A4 pronto da mandare alla squadra.
- Sorgenti in `tabellino/src/` (calcolo in `core.js`, verificato contro i tabellini DataVolley); `python3 tabellino/build.py` ricostruisce `tabellino/index.html`, `python3 tabellino/build.py --claude partita.dvw` la versione per claude.ai.

## File
- `index.html` — lo scout (unico file, motore incluso)
- `sw.js` — copia per l'uso senza rete; cambiare `VERSION` a ogni rilascio
- `manifest.webmanifest`, `icons/` — icona e nome sulla schermata Home
- `fonts/` — Barlow, Barlow Condensed e Barlow Semi Condensed (SIL Open Font License)

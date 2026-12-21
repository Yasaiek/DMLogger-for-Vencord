# DMLogger – it

## 1.7.2

- Stile natalizio: Babbo Natale non viene più tagliato al bordo del riquadro di modifica. Lo attraversa fluido per tutta la larghezza, qualunque sia, e svanisce prima del bordo.
- Stile natalizio: nuova etichetta per i messaggi eliminati. La neve sta sul bordo senza coprire il testo, all'angolo c'è un cappello di Babbo Natale e l'oscillazione è più dolce.

## 1.7.1

- Discord Phoenix: pronto per Sunbird 0.8.7 e le versioni più recenti di Discord, che tengono i plugin di Sunbird in una nuova cartella (Discord-PhoenixData\sunbird). L'installer la trova, ci installa DMLogger e porta il tuo registro e le tue impostazioni, anche dalle cartelle messe da parte da Discord.
- La disinstallazione toglie DMLogger anche dalle cartelle messe da parte, così Sunbird non lo riporta indietro.

## 1.7.0

- Nuovo stile: 🎄 Natale. I riquadri delle modifiche hanno neve che cade, lucine, un bordo a bastoncino di zucchero e cumuli di neve; l'etichetta di un messaggio eliminato ha un cappuccio di neve e Babbo Natale. Con le animazioni «Pazze» le lucine corrono, l'etichetta dondola e la slitta attraversa il riquadro. Si sceglie nelle impostazioni del plugin, alla voce Tema; senza animazioni resta tutto fermo.
- Discord Phoenix riceve i colori di questo stile.
- Se il sistema chiede di ridurre il movimento, nessuno stile si muove più.

## 1.6.3

- Vencord: il testo delle modifiche nel pannello di DMLogger è di nuovo leggibile – il Discord più recente non imposta un colore del testo in quella finestra, e usciva nero. Pannello e riquadro delle modifiche usano ora il colore del testo di Discord (anche col nuovo nome), con uno chiaro di riserva.

## 1.6.2

- Discord Phoenix: il riquadro delle modifiche è più vicino a Vencord – una barra a sinistra, il testo nel colore normale e risaltano solo le parole cambiate, in grassetto in un riquadro con sfondo. (Phoenix colora un'intera riga di un solo colore, una parola non può averne uno suo.)
- Sito: l'anteprima dello stile è accanto alle opzioni e resta visibile scorrendo; un clic la cambia subito.

## 1.6.1

- Discord Phoenix: Phoenix non disegna blocchi di codice colorati, quindi il riquadro delle modifiche ora è fatto di righe nei colori del tuo tema (PRIMA nel colore delle parole tolte, DOPO in quello delle aggiunte, parole cambiate nel riquadro). Il registro si apre sull'elenco delle chat con avatar; una chat mostra i messaggi eliminati e modificati con il filtro Tutto / Eliminati / Modificati. Clic destro su un server → DMLogger → Registra questo server, come in Vencord. Registro, impostazioni e anteprima in 12 lingue. Nomi dei server al posto degli ID.

## 1.6.0

- Discord Phoenix: DMLogger ora è un plugin wasm per Sunbird. Il registro è una vera pagina con avatar, badge colorati ELIMINATO / MODIFICATO, le parole tolte in rosso e quelle aggiunte in verde, le chat con le loro immagini, filtri e ricerca. Sotto un messaggio modificato, il riquadro di Vencord: «Modifica n · data», PRIMA e DOPO con le modifiche evidenziate, nei colori del tuo tema. Nuova icona del pulsante, quella di Vencord. Registro e impostazioni restano; Sunbird aggiorna il plugin da solo.

## 1.5.7

- Correzione per Sunbird 0.8.2: per il Phoenix di un'installazione normale di Discord tiene i plugin in una nuova cartella (Discord\phoenix\sunbird) e lascia indietro quella vecchia. Ora l'installer trova la cartella che Sunbird usa davvero, ci installa DMLogger e ci porta il registro e le impostazioni di Phoenix dalla vecchia cartella.

## 1.5.6

- Correzione: l'installer ora chiude anche Discord Phoenix quando Sunbird lo avvia come DiscordDevelopment.exe, così l'aggiornamento arriva a Phoenix e Discord riparte con i plugin di Sunbird.

## 1.5.5

- L'installer ha «Aggiorna tutto»: mostra dove è installato DMLogger (Discord con Vencord, Discord Phoenix con Sunbird) e in quale versione, e lo aggiorna ovunque in una volta. Se l'installer stesso è più vecchio, prima si aggiorna e quello nuovo continua da solo.

## 1.5.4

- Discord Phoenix: i messaggi eliminati restano in chat anche dopo il riavvio di Discord, come in Vencord – DMLogger li rimette nella cronologia che carica Phoenix. Tornano anche i messaggi eliminati mentre usavi il Discord normale.
- Il log somiglia di più al pannello di Vencord: filtri con contatori, le tue chat come pulsanti, voci raggruppate per giorno con ELIMINATO / MODIFICATO e PRIMA / DOPO. Riesegui l'installer (scegli Discord Phoenix): questa versione richiede un permesso Sunbird in più, che un aggiornamento tramite Sunbird non aggiunge da solo.

## 1.5.3

- Discord Phoenix ha l'aspetto del plugin per Vencord: gli stessi 6 temi (come colori delle righe di DMLogger), messaggi eliminati come etichetta colorata, testo colorato, barrati o sbiaditi, modifiche come riquadro sotto il messaggio, cambiamenti evidenziati nel testo, compatto o solo il testo precedente, e le etichette in 12 lingue. Il log è una pagina con filtri (tutto, eliminati, modificati) e /dmlog <testo> lo cerca. Gruppi e server seguono le stesse regole di Vencord. L'installer porta anche le tue impostazioni di aspetto dal Discord normale.

## 1.5.2

- Discord Phoenix: ora vengono registrati per impostazione predefinita anche i tuoi messaggi, come nel Discord normale. Il pulsante del log è nella casella dei messaggi, a sinistra del pulsante emoji, invece che accanto a Silenzia. Un log vuoto spiega come portare quello del Discord normale.

## 1.5.1

- L'installazione per Discord Phoenix ora trasferisce il log del Discord normale: i messaggi eliminati e modificati registrati lì compaiono nel log di Phoenix, e quelli modificati mostrano anche in Phoenix il testo precedente. Rieseguire l'installer aggiunge solo le novità.

## 1.5.0

- 🔥 Discord Phoenix: DMLogger funziona anche nella nuova app di Discord, tramite Sunbird. I messaggi eliminati restano in chat con una riga rossa «eliminato», sotto quelli modificati c'è il testo precedente e il pulsante accanto a Silenzia apre il log. DM e gruppi per impostazione predefinita.
- L'installer chiede quale Discord: quello normale (Vencord), Discord Phoenix (Sunbird) o entrambi. Sunbird scarica da solo le nuove versioni.
- Nuovo download: dmlogger-sunbird.zip – solo il plugin per Phoenix, da aggiungere a mano in Sunbird (Impostazioni → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 temi: Discord, Cyber (neon, glitch), Anime UwU (pastello, brillantini), Terminale, Vaporwave e Minimal – anche il pannello cambia.
- ✏ 4 modi per le modifiche: riquadro sotto il messaggio, nel messaggio (modifiche segnate), etichetta compatta o solo il vecchio testo.
- 🗑 4 stili per gli eliminati: etichetta rossa, testo rosso, barrato o sbiadito.
- ✨ Animazioni: spente, leggere o pazze (ogni tema ha le sue). Tutto nelle impostazioni del plugin, con anteprima dal vivo.

## 1.3.3

- Correzione: dalla 1.3.0 Discord poteva bloccarsi all'avvio (finestra visibile ma niente cliccabile). Se ti è successo, apri una volta l'installer e clicca Ripara.

## 1.3.2

- La finestra di aggiornamento mostra le novità nella lingua del tuo Discord.
- L'aggiornamento dentro Discord funziona senza git (la versione di Vencord viene letta direttamente dalla sua cartella).

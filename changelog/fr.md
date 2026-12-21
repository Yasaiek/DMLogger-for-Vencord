# DMLogger – fr

## 1.7.2

- Style de Noël : le père Noël n'est plus coupé au bord du cadre de modification. Il traverse toute sa largeur en douceur, quelle que soit sa taille, et s'estompe avant le bord.
- Style de Noël : une nouvelle étiquette pour les messages supprimés. La neige repose sur le bord sans cacher le texte, un bonnet de Noël est accroché au coin et le balancement est plus doux.

## 1.7.1

- Discord Phoenix : prêt pour Sunbird 0.8.7 et les versions récentes de Discord, qui gardent les plugins de Sunbird dans un nouveau dossier (Discord-PhoenixData\sunbird). L'installateur le trouve, y installe DMLogger et reprend ton journal et tes réglages, y compris depuis les dossiers mis de côté par Discord.
- La désinstallation retire aussi DMLogger des dossiers mis de côté, donc Sunbird ne le fait plus revenir.

## 1.7.0

- Nouveau style : 🎄 Noël. Les cadres de modification ont de la neige qui tombe, une guirlande, un bord en sucre d'orge et des congères ; l'étiquette d'un message supprimé porte un bonnet de neige et le Père Noël. Avec les animations « Folles », la guirlande défile, l'étiquette se balance et le traîneau traverse le cadre. À choisir dans les réglages du plugin, sous Thème ; sans animations, tout reste immobile.
- Discord Phoenix reçoit les couleurs de ce style.
- Si le système demande de réduire les animations, plus aucun style ne bouge.

## 1.6.3

- Vencord : le texte des modifications dans le panneau DMLogger est de nouveau lisible – le Discord récent ne fixe aucune couleur de texte dans cette fenêtre, il sortait en noir. Le panneau et l'encadré de modification prennent la couleur de texte de Discord (aussi sous son nouveau nom), avec une couleur claire de secours.

## 1.6.2

- Discord Phoenix : l'encadré de modification se rapproche de Vencord – une barre à gauche, le texte dans sa couleur normale, seuls les mots changés ressortent, en gras dans une case avec fond. (Phoenix colore toute une ligne d'une seule couleur, un mot seul ne peut pas avoir la sienne.)
- Site : l'aperçu du style est à côté des options et reste visible au défilement ; un clic le change aussitôt.

## 1.6.1

- Discord Phoenix : Phoenix ne dessine pas de blocs de code colorés, l'encadré de modification devient donc des lignes aux couleurs de ton thème (AVANT dans la couleur des retraits, APRÈS dans celle des ajouts, mots changés encadrés). Le journal s'ouvre sur la liste de tes discussions avec avatars ; une discussion montre ses messages supprimés et modifiés avec le filtre Tout / Supprimés / Modifiés. Clic droit sur un serveur → DMLogger → Journaliser ce serveur, comme dans Vencord. Journal, réglages et aperçu en 12 langues. Noms des serveurs au lieu des ID.

## 1.6.0

- Discord Phoenix : DMLogger devient un plugin wasm pour Sunbird. Le journal est une vraie page avec avatars, badges colorés SUPPRIMÉ / MODIFIÉ, les mots retirés en rouge et ajoutés en vert, les discussions avec leurs images, des filtres et une recherche. Sous un message modifié, l'encadré de Vencord : « Modification n · date », AVANT et APRÈS avec les changements marqués, aux couleurs de ton thème. Nouvelle icône de bouton, celle de Vencord. Le journal et les réglages restent ; Sunbird met le plugin à jour tout seul.

## 1.5.7

- Correctif pour Sunbird 0.8.2 : pour le Phoenix d'une installation normale de Discord, il garde ses plugins dans un nouveau dossier (Discord\phoenix\sunbird) et laisse l'ancien de côté. L'installateur trouve maintenant le dossier que Sunbird utilise vraiment, y installe DMLogger et y reprend le journal et les réglages Phoenix de l'ancien dossier.

## 1.5.6

- Correctif : l'installateur ferme aussi Discord Phoenix quand Sunbird le lance en DiscordDevelopment.exe, pour que la mise à jour arrive dans Phoenix et que Discord revienne avec les plugins de Sunbird.

## 1.5.5

- L'installateur a « Tout mettre à jour » : il montre où DMLogger est installé (Discord avec Vencord, Discord Phoenix avec Sunbird) et en quelle version, et le met à jour partout d'un coup. Si l'installateur lui-même est plus ancien, il se met d'abord à jour et le nouveau continue tout seul.

## 1.5.4

- Discord Phoenix : les messages supprimés restent dans le chat même après un redémarrage de Discord, comme dans Vencord – DMLogger les remet dans l'historique que charge Phoenix. Les messages supprimés quand tu utilisais le Discord habituel reviennent aussi.
- Le journal ressemble davantage au panneau Vencord : filtres avec compteurs, tes discussions en boutons, entrées groupées par jour avec SUPPRIMÉ / MODIFIÉ et AVANT / APRÈS. Relance l'installateur (choisis Discord Phoenix) : cette version demande une autorisation Sunbird de plus, qu'une mise à jour via Sunbird n'ajoute pas toute seule.

## 1.5.3

- Discord Phoenix ressemble au plugin Vencord : les mêmes 6 thèmes (comme couleurs des lignes de DMLogger), messages supprimés en étiquette colorée, texte coloré, barrés ou estompés, modifications en encadré sous le message, changements marqués dans le texte, compact ou seulement l'ancien texte, et les libellés en 12 langues. Le journal est une page avec filtres (tout, supprimés, modifiés) et /dmlog <texte> y cherche. Groupes et serveurs suivent les mêmes règles que dans Vencord. L'installateur reprend aussi tes réglages d'apparence du Discord habituel.

## 1.5.2

- Discord Phoenix : tes propres messages sont maintenant enregistrés par défaut, comme dans le Discord habituel. Le bouton du journal est dans la zone de saisie, à gauche du bouton emoji, au lieu d'à côté de Rendre muet. Un journal vide explique comment récupérer celui du Discord habituel.

## 1.5.1

- L'installation pour Discord Phoenix transfère maintenant ton journal du Discord habituel : les messages supprimés et modifiés capturés là-bas apparaissent dans le journal de Phoenix, et les messages modifiés montrent aussi leur ancien texte dans Phoenix. Relancer l'installateur n'ajoute que les nouveautés.

## 1.5.0

- 🔥 Discord Phoenix : DMLogger fonctionne aussi dans la nouvelle application de Discord, via Sunbird. Les messages supprimés restent dans le chat avec une ligne rouge « supprimé », les messages modifiés montrent l'ancien texte dessous, et le bouton à côté de Rendre muet ouvre le journal. MP et groupes par défaut.
- L'installateur demande quel Discord : l'habituel (Vencord), Discord Phoenix (Sunbird) ou les deux. Sunbird récupère les nouvelles versions tout seul.
- Nouveau téléchargement : dmlogger-sunbird.zip – le plugin Phoenix seul, à ajouter à la main dans Sunbird (Paramètres → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 thèmes : Discord, Cyber (néon, glitch), Anime UwU (pastel, paillettes), Terminal, Vaporwave et Minimal – le panneau suit aussi le thème.
- ✏ 4 façons d'afficher les modifications : cadre sous le message, dans le message (changements marqués), petite étiquette ou juste l'ancien texte.
- 🗑 4 styles pour les supprimés : étiquette rouge, texte rouge, barré ou estompé.
- ✨ Animations : désactivées, discrètes ou folles (chaque thème a les siennes). Tout est dans les réglages du plugin, avec aperçu en direct.

## 1.3.3

- Correctif : depuis la 1.3.0, Discord pouvait se figer au démarrage (fenêtre visible mais rien de cliquable). Si ça t'est arrivé, lance une fois l'installateur et clique sur Réparer.

## 1.3.2

- La fenêtre de mise à jour affiche les nouveautés dans la langue de ton Discord.
- La mise à jour dans Discord fonctionne sans git (la version de Vencord est lue directement dans son dossier).

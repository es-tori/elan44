# Comptes formateur / directeur — validation et parcours

## Règles
- Nouvelle demande formateur : BAFA avec justificatif privé vérifié.
- Nouvelle demande directeur : BAFA + BAFD avec justificatifs privés vérifiés et RAE valide au jour de la décision, dans le calendrier Europe/Paris.
- Le fichier est contrôlé côté serveur (taille, MIME, signature, empreinte SHA-256). Le bureau confirme avoir examiné les diplômes ; le nom du fichier seul ne justifie aucune validation.
- Les comptes déjà approuvés ne sont pas soumis à une validation rétroactive. Leurs rôles, statuts, pièces et textes historiques sont conservés.
- Aucun accès métier avant approbation : garde serveur, routes et règles de lecture des données métier ; le marqueur User.member_access_approved est protégé.
- Un refus impose un commentaire, horodaté et attribué à son auteur, visible au demandeur. Le refus agit sur la validation et ne suspend jamais le compte.
- Correction et nouvelle soumission conservent toutes les décisions et pièces. Modifier une demande déjà soumise impose une nouvelle soumission.
- Le bureau peut examiner les dossiers selon les permissions administratives existantes. Il ne peut pas suspendre ni administrer les rôles.
- Les mises à jour du dossier sont sérialisées par un verrou conditionnel ; les écritures d’état et d’historique sont atomiques.
- La suppression administrative ordinaire d’une ancienne demande est refusée si elle possède un historique de décisions. Le traitement explicite de suppression des données personnelles reste distinct.

## Parcours
- Texte historique conservé sans interprétation ni réécriture.
- Entrées manuelles de stage : BAFA/BAFD, dates, organisme et notes.
- Entrées manuelles d’animation / direction : dates, organisme, nombre approximatif d’enfants (inconnu autorisé), type d’ACM et notes.
- Les modifications et retraits sont historisés.
- Les stages attribués via StageTeam apparaissent automatiquement, une fois par stage, avec l’origine Élan. Ils ne modifient jamais les entrées manuelles. Une affectation n’atteste ni la présence ni l’obtention d’un diplôme.
- Les stages annulés ou supprimés sont exclus. Les stages futurs sont distingués.
- Les pièces privées sont accessibles uniquement au propriétaire et aux administrateurs habilités via une URL temporaire.
- Les anciennes pièces externes restent consultables comme pièces non vérifiées et ne suffisent pas à une nouvelle validation.

## Migration et vérification
- Huit fiches existantes vérifiées sans modification de leur statut, rôle ou historique.
- Les quatre comptes formateur/directeur actifs existants ont reçu uniquement le marqueur technique conservant leurs accès actuels, sans nouveau rôle.
- Aucun historique, diplôme ou parcours existant n’a été supprimé ni réécrit.
- 519 tests réussis, incluant les appels backend directs, droits administratifs, profils BAFA/BAFD, RAE, refus commentés, nouvelles soumissions, concurrence, échec partiel, pièces privées et parcours automatiques.
- Construction de production et contrôle des fichiers d’interface modifiés réussis.

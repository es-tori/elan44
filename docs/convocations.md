# Convocations et rappels de stages

## Utilisation
- Dans un stage, onglet Inscriptions : le bloc Convocations prépare l’envoi à tous les dossiers intégralement réglés, hors refus, annulations et suppressions.
- Le bouton d’envoi groupé demande confirmation du nombre de destinataires et de la version. Le récapitulatif distingue les envois confirmés, les échecs, les résultats incertains et les destinataires ignorés.
- Les stagiaires déjà servis pour cette version sont ignorés. Un nouvel inscrit éligible apparaît lors de la préparation suivante.
- Depuis la fiche d’un stagiaire, le même suivi et les mêmes protections s’appliquent à l’envoi individuel. L’ancien bouton Convocation passe aussi par ce suivi.
- Les échecs explicitement non acceptés par Gmail peuvent être repris séparément, au maximum trois tentatives par dossier et version.
- Les résultats incertains ne sont jamais renvoyés automatiquement.
- L’historique conserve le destinataire, le stage, la version, les tentatives, la date, le statut, l’erreur et l’identifiant Gmail disponible. Le récapitulatif groupé n’affiche pas les adresses.
- Un changement du contenu, des pièces jointes ou des informations utiles du stage produit une nouvelle version. « Nouvelle version » crée aussi une révision explicite, sans envoyer de message. Ne pas l’utiliser comme simple reprise technique d’un résultat incertain.

## Rappels
Le contrôle horaire actif utilise Europe/Paris. Il calcule J-10/J-7 en jours de calendrier, y compris au changement d’heure. Une seule notification partagée est créée par stage, date de début et échéance. Les administrateurs actifs concernés la voient chacun avec leur propre état de lecture. Une tâche rejouée met à jour le même rappel.

Aucun rappel n’est créé pour un stage annulé/supprimé, sans inscrit éligible, ou dont tous les inscrits ont reçu la version applicable. Le nombre restant inclut les envois/historiques à vérifier.

Workflow : Rappels des convocations J-10 et J-7.
Identifiant : 6b0c11342a3a66e47d677f34.
Exécution de contrôle réussie : be093993-b248-452f-8c0e-4606a0fd9c33.

## Fiabilité et historique
Le verrou atomique du stage empêche deux traitements simultanés. Les états durables prepared/sending/sent/failed/uncertain protègent les reprises après interruption. Un résultat inconnu reste bloqué ; aucune expiration de verrou ne suffit à autoriser un nouvel envoi incertain.

Gmail doit retourner un identifiant d’envoi pour le statut envoyé. Une vérification ultérieure peut confirmer un message réellement présent dans les messages envoyés, en retrouvant son Message-ID et sa date Gmail. Une recherche vide n’autorise jamais un renvoi.

La connexion Gmail existante autorise uniquement l’envoi. La vérification automatique des messages envoyés demandera un droit de lecture supplémentaire, non ajouté par cette modification. Sans ce droit, l’application conserve le statut à vérifier et demande un contrôle manuel de la boîte connectée.

Les anciens journaux sans version et sans preuve Gmail sont conservés comme historiques à vérifier. Ils ne déclenchent pas de renvoi groupé aveugle, et ne sont pas requalifiés artificiellement en envois confirmés.

## Contrôles
450 tests réussis, dont 39 nouveaux scénarios de convocations ; compilation et vérification des fichiers d’interface modifiés réussies. Les tests simulent le prestataire : aucun email réel de convocation n’a été envoyé pour les vérifier. L’exécution réelle du workflow ne déclenche que les notifications internes prévues.

Documentation prestataire :
- https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send
- https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list

# Corrections du parcours de création formateur/directeur

- Les ajouts de diplôme et les remplacements sont explicitement distingués. La catégorie d’une modification existante reste verrouillée ; « Ajouter un autre diplôme » repart d’un nouvel enregistrement.
- Chaque nouveau diplôme reçoit un sélecteur de fichier indépendant. Après un ajout réussi, le fichier et la date RAE sont réinitialisés, puis le diplôme obligatoire suivant est proposé. Une erreur conserve le brouillon pour permettre de réessayer.
- BAFA et BAFD peuvent être ajoutés dans les deux sens, y compris avec deux fichiers portant le même nom. Un ajout ne réutilise pas l’identifiant du diplôme précédent.
- La règle de validation reste : formateur BAFA ; directeur BAFA + BAFD avec RAE valide. Aucune approbation automatique.
- L’historique F2F est consultable depuis le profil pendant la demande de compte, avant approbation. Cette exception concerne exclusivement l’historique du compte connecté. Les comptes suspendus/supprimés sont bloqués, les historiques d’autrui restent réservés au bureau et les commentaires confidentiels ne sont jamais renvoyés aux demandeurs.
- La saisie libre historique de parcours est retirée du profil et de la modification administrative ; les anciens textes restent accessibles en consultation. Le commentaire libre des entrées de stage est également retiré de la saisie, sans supprimer les notes déjà enregistrées. Les parcours structurés sont conservés.
- Aucune migration ni modification de données réelles : profils, diplômes et participations F2F existants préservés.
- 650 tests réussis, avec régressions interactives sur le véritable formulaire dans un DOM, contrôle des deux ordres d’ajout, nom de fichier identique, RAE obligatoire, erreur d’enregistrement, conservation du diplôme précédent et accès F2F en attente sans fuite de commentaires.
- Contrôle des composants modifiés et construction de production validés.

# Remboursements de frais : confirmation et information par email

## État inspecté et règle retenue
StageFrais ne possédait que les statuts du justificatif (à vérifier, validé, refusé, remplacement demandé). Aucun de ces statuts ne prouve un remboursement effectué.
Des champs distincts, sans valeur par défaut ni migration des anciens frais, enregistrent désormais la confirmation administrative du remboursement, son montant réellement remboursé, sa date effective (calendrier Europe/Paris), l’auteur et la date de saisie.
La confirmation exige un frais validé avec une revue effective et une attestation explicite de l’administrateur. Elle n’exécute aucun paiement ni email. Un remboursement déjà confirmé n’est pas requalifié ou écrasé par un second clic.

## Destinataires et contenu
L’utilisateur a confirmé que l’information au stage concerne uniquement son équipe formateurs/directeurs.
Les destinataires sont résolus côté serveur à partir du bénéficiaire ou des affectations StageTeam, sans accepter d’adresses fournies par le navigateur. L’équipe éligible comprend les formateurs et directeurs actifs approuvés ; les affectations et adresses identiques sont dédupliquées.
L’administration voit les noms, adresses, statuts et messages avant l’envoi et doit confirmer.
Chaque email est envoyé individuellement avec le connecteur Gmail et la mise en page commune existants. Le bénéficiaire reçoit son propre montant. Les autres membres reçoivent la référence du remboursement, le stage, la date et le statut, sans identité du bénéficiaire, montant, coordonnées bancaires, désignation libre, justificatif, notes confidentielles ni adresses d’autres destinataires.
Aucun message « remboursement effectué » n’est possible pour un simple frais validé ou une demande non confirmée. L’interface décrit alors exactement le statut actuel.
Le contenu n’invente aucun mode de paiement.

## Fiabilité et permissions
L’API nécessite un rôle administratif explicite existant : super_administrateur, administrateur_membre ou administrateur_bureau. Les membres, directeurs sans rôle administratif, rôles métier permanent sans autorisation, administrateurs techniques sans niveau explicite, comptes suspendus et anonymes sont refusés.
Les marqueurs de remboursement et le journal d’envoi ne peuvent pas être modifiés directement par les rôles subordonnés : leurs opérations passent par l’API autorisée. Le journal n’est lisible que par les trois niveaux administratifs.
Une empreinte de prévisualisation lie l’envoi à la version, au montant, à la date, aux destinataires, à leurs états et aux messages. Une modification impose une nouvelle vérification.
Un verrou conditionnel par frais sérialise les requêtes concurrentes. Le journal persistant enregistre les états préparé, en cours, confirmé par Gmail, échec ou incertain, avec destinataire, auteur/date de chaque tentative, identifiant Gmail et résultat.
Les envois sont traités par lots de huit ; l’interface poursuit la liste initialement confirmée tant que les destinataires et messages ne changent pas.
Le dédoublonnage s’applique aussi entre envoi au bénéficiaire et envoi au stage. Les nouveaux membres sont seuls inclus au prochain envoi.
Une réponse Gmail doit contenir un identifiant avant de déclarer un succès. Les refus explicites sont réessayables uniquement pour leurs destinataires, trois tentatives maximum par génération. Les réponses incertaines et interruptions après acceptation possible ne sont jamais réessayées automatiquement ; une vérification Gmail est nécessaire.
Un nouvel envoi après un succès (ou après épuisement des échecs explicites) demande une confirmation spécifique et un motif, et crée une nouvelle génération liée à l’envoi précédent. Les anciennes tentatives restent conservées.
Les secrets et le connecteur Gmail restent exclusivement côté serveur. Aucune permission Gmail supplémentaire n’a été ajoutée.

## Vérification
627 tests réussis, dont 45 nouveaux : individuel, stage, liste de destinataires, permissions, statuts non effectués, données privées, confirmations, doublons/concurrence, nouveaux membres, envois partiels, erreurs, incertitude, limites de reprise et renvoi volontaire.
Contrôle des composants modifiés et construction de production réussis.
Le frais existant a été comparé intégralement avant et après : inchangé. Aucun email réel ni remboursement réel n’a été déclenché pendant les tests.

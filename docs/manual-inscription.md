# Ajout manuel des inscriptions

L’ajout manuel reprend la définition active InscriptionForm et le même moteur de conditions que l’inscription publique. Les champs liés à l’âge, au stage, à la structure payeuse et aux aides suivent donc les règles existantes. Aucune question n’a été créée.

Le bureau saisit le montant déjà encaissé (amount_paid). Le prix contractuel provient du stage lorsque le dialogue crée le dossier. Exemple : 100 € encaissés sur 459 €. Le choix CB ou trois fois ne déclenche aucun paiement ni prélèvement. La validation administrative ne constitue pas une confirmation de règlement. Les dates historiques ne sont pas modifiées.

Les réponses et pièces obligatoires sont contrôlées côté serveur. Les pièces utilisent le stockage privé et les sessions d’envoi existants ; les réponses masquées sont écartées. L’accord ne doit être coché que s’il a été recueilli ; aucun événement de consentement du stagiaire n’est fabriqué au nom du bureau.

Les dossiers existants ne sont pas migrés. Les trois rôles administratifs existants conservent leurs permissions ; les autres rôles ne peuvent pas créer via cette fonction.

Validation : 680 tests réussis, dont 25 tests backend et 5 tests de rendu/interactions couvrant l’ajout manuel, les cinq moyens de paiement, les conditions, les pièces, les permissions et les échecs de nettoyage après création. Compilation et contrôle du code des composants modifiés réussis. Aucun dossier réel ni paiement n’a été créé pour les tests.

# Guide de démonstration PhishGuard

Ce guide décrit une démonstration Sepolia avec un administrateur, un rapporteur
et trois validateurs. Les commandes sont écrites pour **l’Invite de commandes
Windows (CMD)**. Les clés privées ci-dessous sont des emplacements fictifs:
remplacez-les localement par vos propres clés et ne les partagez jamais.

> **Déploiement:** le guide explique comment déployer, mais le déploiement
> envoie des transactions sur Sepolia et n’est pas autorisé par défaut.
> N’exécutez l’étape 4 qu’après avoir obtenu une approbation explicite.

## 1. Préparer l’environnement

Ouvrez CMD dans le dossier du projet et vérifiez les outils:

```cmd
cd /d E:\MyProjectBlockchain\octio
node --version
npm.cmd --version
python --version
```

Installez les dépendances:

```cmd
npm.cmd install
python -m pip install web3 python-dotenv
```

Si `.env` n’existe pas encore, créez-le à partir du modèle:

```cmd
if not exist .env copy .env.example .env
```

Complétez `.env` localement avec:

| Variable | Valeur |
|---|---|
| `SEPOLIA_RPC_URL` | URL du fournisseur RPC Sepolia |
| `PRIVATE_KEY` | Clé privée du compte qui signe les commandes |
| `THREAT_REGISTRY_ADDRESS` | Adresse Sepolia de `ThreatRegistry` |
| `THREAT_VALIDATION_ADDRESS` | Adresse Sepolia de `ThreatValidation` |

Les adresses des contrats ne sont disponibles qu’après leur déploiement. Les
clés OpenRouter et VirusTotal ne sont pas nécessaires pour les commandes
PhishGuard. Les analyses de ces services, lorsqu’elles sont utilisées, restent
des avis et ne modifient pas les statuts.

Ne publiez pas `.env` et ne copiez pas une vraie clé privée dans un rapport,
une capture d’écran ou un dépôt Git.

## 2. Vérifier les tests locaux

Ces tests utilisent une blockchain locale en mémoire; ils ne déploient rien sur
Sepolia et ne nécessitent aucune clé:

```cmd
npm.cmd test
python -m unittest discover -s tests -v
```

Les tests vérifient notamment que trois validateurs distincts sont requis par
défaut et qu’un rapporteur ne peut pas confirmer son propre rapport.

## 3. Préparer les comptes de la démonstration

Utilisez cinq comptes distincts:

1. **Administrateur** — le compte qui a déployé `ThreatValidation`.
2. **Rapporteur** — celui qui signale le faux portail.
3. **Validateur 1**
4. **Validateur 2**
5. **Validateur 3**

Obtenez les **adresses publiques** des trois validateurs depuis leur
portefeuille. Chaque compte qui envoie une transaction doit avoir assez d’ETH
Sepolia pour le gas. Le rapporteur ne doit pas être ajouté comme validateur
pour ce scénario.

## 4. Déployer les contrats — approbation explicite requise

Si les deux contrats n’ont pas encore été déployés, arrêtez-vous ici jusqu’à
l’approbation explicite du déploiement. Après approbation seulement, renseignez
`SEPOLIA_RPC_URL` et `PRIVATE_KEY` de l’administrateur dans `.env`, puis lancez:

```cmd
npm.cmd run deploy:sepolia
```

Le script déploie `ThreatRegistry`, déploie `ThreatValidation` avec l’adresse
du registre, puis relie le registre au contrat de validation. Il affiche les
deux adresses et l’administrateur. Copiez ces **adresses publiques** dans
`THREAT_REGISTRY_ADDRESS` et `THREAT_VALIDATION_ADDRESS` dans `.env`.

Le script ne configure pas automatiquement les validateurs: cette opération
est faite ensuite par l’administrateur.

## 5. Autoriser les trois validateurs

Dans CMD, définissez la clé de l’administrateur pour cette fenêtre, puis
autorisez chacune des trois adresses publiques:

```cmd
set "PRIVATE_KEY=CLE_PRIVEE_ADMIN"
python phishguard.py add-validator ADRESSE_PUBLIQUE_VALIDATEUR_1
python phishguard.py add-validator ADRESSE_PUBLIQUE_VALIDATEUR_2
python phishguard.py add-validator ADRESSE_PUBLIQUE_VALIDATEUR_3
```

Remplacez les valeurs fictives par les vraies valeurs localement. Chaque
commande envoie une transaction. Une adresse non autorisée ne pourra pas
confirmer de rapport. Le seuil reste à sa valeur par défaut de trois.

## 6. Signaler le faux portail universitaire

Utilisez le compte du rapporteur:

```cmd
set "PRIVATE_KEY=CLE_PRIVEE_RAPPORTEUR"
python phishguard.py report "https://portail.universite.example/connexion"
```

La commande normalise l’URL, l’enregistre et affiche son identifiant ainsi que
la transaction. Notez l’identifiant affiché. Les commandes suivantes utilisent
`1` comme exemple; remplacez-le si votre identifiant est différent.

Vérifiez le signalement:

```cmd
python phishguard.py list
```

Le statut initial doit être `Reported`. Un signalement n’est pas encore une
confirmation.

## 7. Faire confirmer le rapport par trois personnes

Chaque validateur signe avec sa propre clé. Après chaque commande, vérifiez le
nombre de confirmations et le statut affichés:

```cmd
set "PRIVATE_KEY=CLE_PRIVEE_VALIDATOR_1"
python phishguard.py confirm 1
```

Résultat attendu: `UnderReview (1/3)`.

```cmd
set "PRIVATE_KEY=CLE_PRIVEE_VALIDATOR_2"
python phishguard.py confirm 1
```

Résultat attendu: `UnderReview (2/3)`.

```cmd
set "PRIVATE_KEY=CLE_PRIVEE_VALIDATOR_3"
python phishguard.py confirm 1
```

Résultat attendu: `ConfirmedPhishing (3/3)`.

Chaque commande `confirm` envoie une transaction. Un validateur ne peut
confirmer le même rapport qu’une fois. Le rapporteur ne peut jamais confirmer
son propre signalement. L’administrateur ne peut pas contourner le seuil.

## 8. Vérifier l’avertissement et l’historique

La normalisation rend l’URL suivante équivalente au rapport:

```cmd
python phishguard.py check "HTTPS://PORTAIL.UNIVERSITE.EXAMPLE:443/connexion#accueil"
```

L’application doit afficher un avertissement parce que le statut on-chain est
`ConfirmedPhishing`. La casse du schéma et de l’hôte est ignorée, le port HTTPS
par défaut est retiré et le fragment `#accueil` ne participe pas au hash.

Consultez ensuite tous les rapports et l’historique des changements de statut:

```cmd
python phishguard.py list
python phishguard.py history 1
```

L’historique du rapport montre:

1. `None -> Reported`, effectué par le rapporteur.
2. `Reported -> UnderReview`, déclenché par le premier validateur.
3. `UnderReview -> ConfirmedPhishing`, déclenché par le troisième validateur.

La deuxième confirmation reste visible dans les événements de confirmation,
mais ne crée pas de nouveau changement de statut puisque le rapport était déjà
`UnderReview`.

## Commandes disponibles

```cmd
python phishguard.py report URL
python phishguard.py list
python phishguard.py confirm ID
python phishguard.py check URL
python phishguard.py history ID
python phishguard.py add-validator ADRESSE
python phishguard.py remove-validator ADRESSE
python phishguard.py set-threshold N
```

Les opérations d’administration nécessitent la clé de l’administrateur. Le
seuil ne peut pas être inférieur à deux. Pour le scénario présenté ici, gardez
le seuil par défaut de trois.

Dans PowerShell, l’équivalent de `set "PRIVATE_KEY=..."` est:

```powershell
$env:PRIVATE_KEY = "CLE_PRIVEE_DU_COMPTE"
```

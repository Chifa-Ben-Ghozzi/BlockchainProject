# PhishGuard — signalement collaboratif d’URL d’hameçonnage

PhishGuard est un projet universitaire adapté à partir d’OCTIO. Il permet à
toute personne de signaler une URL et exige plusieurs validations indépendantes
avant que son statut passe à `ConfirmedPhishing`.

**Author:** James Kabingu -- [OCTIO-Labs](https://github.com/OCTIO-Labs) | [Vektasafe](https://github.com/vektasafe)

**GitHub:** github.com/vektasafe/octio

**Portfolio:** vektasafe.github.io
**Licence:** MIT

## Architecture

- `contracts/ThreatRegistry.sol` accepte les signalements, calcule le hash
  Keccak-256 de l’URL normalisée, attribue un identifiant unique et conserve
  l’historique des statuts.
- `contracts/ThreatValidation.sol` gère les validateurs autorisés et applique
  le seuil de confirmations. Le seuil par défaut est de trois validateurs
  distincts; son minimum est deux.
- `phishguard.py` fournit les commandes de signalement, consultation,
  confirmation, vérification et historique.
- `web3_bridge.py` reste un point d’entrée compatible et délègue à
  `phishguard.py`.
- `scripts/deploy.js` déploie les deux contrats sur Sepolia et relie le
  registre au contrat de validation.

Le dossier `foundry/` conserve uniquement le contrat d’exemple `Counter`; le
projet PhishGuard utilise Hardhat comme unique outil de compilation, test et
déploiement.

Le registre accepte un signalement de n’importe quelle adresse. Seul
`ThreatValidation` peut modifier son statut. Le premier validateur fait passer
le signalement à `UnderReview`; le troisième (ou le validateur qui atteint le
seuil configuré) le fait passer à `ConfirmedPhishing`. Le rapporteur ne peut
pas valider son propre signalement. L’administrateur gère les validateurs et le
seuil, mais ne peut pas confirmer seul un signalement.

### Normalisation des URL

Avant calcul du hash, les deux contrats et la CLI appliquent les mêmes règles:

1. Retirer les espaces ASCII au début et à la fin.
2. N’accepter que les URL absolues `http://` ou `https://`.
3. Mettre le schéma et l’hôte en minuscules.
4. Refuser les identifiants intégrés à l’URL; les hôtes non ASCII doivent être
   fournis sous leur forme IDNA.
5. Supprimer le port par défaut (`80` pour HTTP, `443` pour HTTPS).
6. Supprimer le fragment `#...`.
7. Ajouter `/` si le chemin est vide.
8. Préserver le chemin et la requête tels quels, y compris leur casse et les
   ports non par défaut.

Ainsi, ` HTTPS://PORTAIL.UNIVERSITE.EXAMPLE:443#x ` devient
`https://portail.universite.example/`. Le hash enregistré est
`keccak256(UTF-8(URL_normalisée))`; une seconde soumission de la même URL
normalisée est rejetée.

Les résultats d’IA, de VirusTotal et les scores locaux sont des **avis
informatifs uniquement**. Ils ne modifient jamais l’état on-chain et ne peuvent
pas confirmer un signalement. Seuil et validations font autorité.

## Installation

Prérequis: Node.js, npm, Python 3 et un compte RPC Sepolia.

```powershell
npm install
python -m pip install web3 python-dotenv
Copy-Item .env.example .env
```

Complétez `.env` avec les informations de votre environnement:

```dotenv
SEPOLIA_RPC_URL="https://votre-rpc-sepolia"
PRIVATE_KEY="cle-privee-du-compte-utilise"
THREAT_REGISTRY_ADDRESS="adresse-du-contrat-registre"
THREAT_VALIDATION_ADDRESS="adresse-du-contrat-validation"
OPENROUTER_API_KEY="cle-openrouter-optionnelle"
VIRUSTOTAL_API_KEY="cle-virustotal-optionnelle"
```

`PRIVATE_KEY` doit correspondre au compte qui signe la commande. Ce compte doit
être rapporteur, validateur autorisé ou administrateur selon l’action. Ne
partagez jamais `.env` et ne publiez jamais de clé privée. Les adresses de
contrats sont celles affichées par le script de déploiement.

## Compiler et tester

Les tests sont locaux et ne nécessitent ni clé ni connexion à Sepolia:

```powershell
npm test
python -m unittest discover -s tests
```

Les tests de `ThreatRegistry` et `ThreatValidation` sont séparés dans
`test/ThreatRegistry.test.js` et `test/ThreatValidation.test.js`. Ils couvrent
la normalisation, les doublons, les permissions, l’auto-validation, les doubles
confirmations, le seuil et l’historique.

## Déploiement Sepolia

Le script de déploiement utilise `SEPOLIA_RPC_URL` et `PRIVATE_KEY` depuis
`.env`:

```powershell
npm run deploy:sepolia
```

Cette commande déploie les deux contrats et lie le registre au validateur.
Recopiez les deux adresses affichées dans `.env`. **Aucun déploiement n’est
effectué par les tests. N’exécutez cette commande que si le déploiement est
explicitement autorisé.**

## Démonstration: un rapporteur et trois validateurs

Le guide pas-à-pas Windows, avec les explications et sorties attendues, se
trouve dans [DEMONSTRATION.md](./DEMONSTRATION.md).

Après déploiement, l’administrateur autorise trois comptes distincts. Dans
PowerShell, définissez la clé privée du compte concerné avant chaque commande;
ne mettez pas une vraie clé dans l’historique partagé d’un terminal. Chaque
compte qui signe une transaction doit disposer d’ETH Sepolia pour payer le gas.

```powershell
# Administrateur: autoriser les trois validateurs
$env:PRIVATE_KEY = "<cle-privee-admin>"
python phishguard.py add-validator 0x<adresse-validateur-1>
python phishguard.py add-validator 0x<adresse-validateur-2>
python phishguard.py add-validator 0x<adresse-validateur-3>

# Rapporteur: signaler le faux portail universitaire
$env:PRIVATE_KEY = "<cle-privee-rapporteur>"
python phishguard.py report "https://portail.universite.example/connexion"
# La commande affiche l’identifiant du rapport; supposons qu’il s’agisse de 1.

# Chaque validateur utilise sa propre adresse et sa propre clé
$env:PRIVATE_KEY = "<cle-privee-validateur-1>"
python phishguard.py confirm 1
# Statut: UnderReview (1/3)

$env:PRIVATE_KEY = "<cle-privee-validateur-2>"
python phishguard.py confirm 1
# Statut: UnderReview (2/3)

$env:PRIVATE_KEY = "<cle-privee-validateur-3>"
python phishguard.py confirm 1
# Statut: ConfirmedPhishing (3/3)

# Consultation, avertissement et historique
python phishguard.py list
python phishguard.py check "https://PORTAIL.UNIVERSITE.EXAMPLE:443/connexion#accueil"
python phishguard.py history 1
```

La vérification de l’URL normalisée affiche un avertissement uniquement quand
le contrat indique `ConfirmedPhishing`. Un signalement `Reported` ou
`UnderReview` n’est pas présenté comme confirmé.

## Attribution et licence d’origine

PhishGuard est une adaptation universitaire du projet OCTIO. Le crédit à
James Kabingu et les informations d’auteur et de licence d’origine ci-dessus
sont conservés.

Le dépôt fourni ne contient pas de fichier `LICENSE`; aucune licence distincte
n’est ajoutée par cette adaptation.

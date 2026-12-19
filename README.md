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

## Interface web

L’interface française se trouve dans `frontend/`. Elle utilise Vite, React et
ethers v6. Les pages de consultation lisent Sepolia directement avec le RPC;
MetaMask n’est nécessaire que pour les actions qui envoient une transaction.
Les clés privées, phrases de récupération et clés d’API ne sont jamais
demandées par l’application.

### Installation et configuration

Installez d’abord les dépendances Hardhat à la racine, puis les dépendances
frontend. Le script Node du frontend compile les contrats avec la configuration
Hardhat du projet et copie uniquement leurs ABI depuis `artifacts/` au moment
du démarrage, des tests ou du build.

```powershell
npm.cmd install
Set-Location frontend
npm.cmd install
Copy-Item .env.example .env
```

Complétez `frontend/.env` avec les adresses des deux contrats déjà déployés et
un RPC Sepolia:

```dotenv
VITE_THREAT_REGISTRY_ADDRESS="0x..."
VITE_THREAT_VALIDATION_ADDRESS="0x..."
VITE_SEPOLIA_RPC_URL="https://votre-fournisseur-rpc-sepolia"
VITE_DEPLOY_BLOCK="12345678"
```

Remplacez `VITE_DEPLOY_BLOCK` par le numéro de bloc du déploiement du registre;
les recherches d’événements commencent à ce bloc et sont découpées en plages
pour respecter les limites des fournisseurs RPC. Ne partagez pas
`frontend/.env` et ne le commitez pas.

### Démarrer, tester et construire

Depuis `frontend/`:

```powershell
npm.cmd run dev
npm.cmd test
npm.cmd run build
```

Connectez uniquement MetaMask pour signaler, confirmer ou administrer des
validateurs. Si MetaMask n’est pas sur Sepolia, l’application propose le
changement de réseau. Les pages de consultation, de liste et de vérification
restent accessibles sans portefeuille connecté. L’application n’effectue
aucune transaction automatiquement; chaque action doit être initiée puis
signée par l’utilisateur.

### Démonstration avec cinq comptes MetaMask

Préparez cinq comptes Sepolia distincts et financez les comptes qui signeront
avec de l’ETH Sepolia pour le gas:

1. **Administrateur**: compte défini comme administrateur du contrat
   `ThreatValidation`. Connectez-le, ouvrez le panneau administrateur et
   autorisez les trois adresses de validation.
2. **Étudiant rapporteur**: connectez ce compte et signalez
   `https://portail-factice.universite.example/connexion`. Le domaine `.example`
   est fictif et réservé à la documentation; ne le visitez pas.
3. **Validateur 1**: basculez MetaMask vers cette adresse, ouvrez le panneau
   validateur et confirmez le rapport.
4. **Validateur 2 puis Validateur 3**: répétez avec chacun des comptes
   distincts. Le rapport passe en examen à la première confirmation, puis le
   statut devient « Phishing confirmé » lorsque le seuil configuré est atteint
   (trois par défaut).
5. **Vérification**: ouvrez « Vérifier une URL », collez la même adresse et
   consultez le verdict on-chain. Cette page fonctionne sans connecter de
   portefeuille et affiche un avertissement fort après confirmation.

La page « Mode démonstration » suit ces cinq étapes en lisant l’état on-chain et
indique l’adresse MetaMask à utiliser pour l’étape suivante. Le rapporteur ne
peut jamais confirmer son propre signalement; l’administrateur ne peut pas
confirmer seul un rapport.

L’interface web conserve l’attribution d’origine à James Kabingu et OCTIO ainsi
que la notice MIT ci-dessus. Aucun fichier `LICENSE` distinct n’est ajouté.

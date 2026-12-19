import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  FileSearch,
  Flag,
  Gauge,
  Link2,
  ListFilter,
  LoaderCircle,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { isAddress } from "ethers";
import { normalizeAndHashUrl } from "./lib/url";
import { STATUS, STATUS_LABELS } from "./lib/chain";
import { getConfirmationBlockReason } from "./lib/roles";
import { usePhishGuard } from "./usePhishGuard";
import { ValidatorConfirmation } from "./components/ValidatorConfirmation";
import {
  AddressValue,
  CopyValue,
  EmptyState,
  ErrorState,
  formatDate,
  LoadingState,
  RoleBadge,
  shortHash,
  StatusBadge,
  TransactionStatus,
} from "./components/Common";

const NAV_ITEMS = [
  { id: "home", label: "Accueil", icon: Gauge },
  { id: "report", label: "Signaler une URL", icon: Flag },
  { id: "reports", label: "Signalements", icon: ListFilter },
  { id: "validator", label: "Panneau validateur", icon: ShieldCheck },
  { id: "admin", label: "Panneau administrateur", icon: Users },
  { id: "check", label: "Vérifier une URL", icon: FileSearch },
  { id: "demo", label: "Mode démonstration", icon: CircleHelp },
];

function PageTitle({ eyebrow, title, description, action }) {
  return (
    <div className="page-title">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function SectionCard({ title, children, className = "" }) {
  return (
    <section className={`card ${className}`}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

function ReportLink({ report, onOpen }) {
  return (
    <button className="report-link" type="button" onClick={() => onOpen(report.id)}>
      Signalement #{report.id} <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

function ReportTable({ reports, onOpen, showSearch = true }) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...reports]
      .filter((report) => statusFilter === "all" || report.status === Number(statusFilter))
      .filter((report) => !query
        || report.url.toLowerCase().includes(query)
        || report.hash.toLowerCase().includes(query))
      .sort((first, second) => {
        if (sort === "oldest") return first.id - second.id;
        if (sort === "status") return first.status - second.status || second.id - first.id;
        return second.id - first.id;
      });
  }, [reports, search, sort, statusFilter]);

  return (
    <div>
      {showSearch && (
        <div className="table-controls">
          <label>
            <span>Rechercher par URL ou hash</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Ex. universite.example ou 0x…"
            />
          </label>
          <label>
            <span>Filtrer par statut</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">Tous les statuts</option>
              <option value={STATUS.REPORTED}>Signalé</option>
              <option value={STATUS.UNDER_REVIEW}>En cours de validation</option>
              <option value={STATUS.CONFIRMED_PHISHING}>Phishing confirmé</option>
            </select>
          </label>
          <label>
            <span>Trier</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">Plus récents</option>
              <option value="oldest">Plus anciens</option>
              <option value="status">Statut</option>
            </select>
          </label>
        </div>
      )}
      {!filtered.length ? (
        <EmptyState>
          {reports.length ? "Aucun signalement ne correspond à ces filtres." : "Aucun signalement on-chain pour le moment."}
        </EmptyState>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">URL normalisée</th>
                <th scope="col">Hash</th>
                <th scope="col">Rapporteur</th>
                <th scope="col">Statut</th>
                <th scope="col">Confirmations</th>
                <th scope="col">Date UTC</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((report) => (
                <tr key={report.id}>
                  <td><button className="text-button" type="button" onClick={() => onOpen(report.id)}>#{report.id}</button></td>
                  <td className="url-cell">{report.url}</td>
                  <td>
                    <span className="hash-cell" title={report.hash}>{shortHash(report.hash)}</span>
                    <CopyValue value={report.hash} label="Copier le hash" />
                  </td>
                  <td><AddressValue address={report.reporter} /></td>
                  <td><StatusBadge status={report.status} /></td>
                  <td>{report.confirmations} / {report.threshold}</td>
                  <td>{formatDate(report.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Dashboard({ state, demoUrl, onNavigate }) {
  const { snapshot, account, walletChainId, role, connectWallet, isWrongNetwork, switchToSepolia } = state;
  const reports = snapshot?.reports || [];
  const countByStatus = (status) => snapshot ? reports.filter((report) => report.status === status).length : "—";
  let normalizedDemoUrl = "";
  try {
    normalizedDemoUrl = normalizeAndHashUrl(demoUrl).normalizedUrl;
  } catch {
    normalizedDemoUrl = "";
  }
  const demoReport = reports.find((report) => report.url === normalizedDemoUrl);
  const demoValidators = (snapshot?.validators || []).filter((validator) => (
    validator.toLowerCase() !== snapshot?.admin?.toLowerCase()
    && validator.toLowerCase() !== demoReport?.reporter?.toLowerCase()
  ));
  const demoThresholdReached = Boolean(demoReport && demoReport.confirmations >= (snapshot?.threshold || 3));
  const demoSteps = [
    { done: Boolean(state.isAdmin && walletChainId === 11155111), label: "Compte administrateur connecté", detail: "Connectez l’administrateur dans MetaMask sur Sepolia." },
    { done: demoValidators.length >= 3, label: "Trois validateurs autorisés", detail: `${demoValidators.length} / 3 comptes séparés de l’administrateur et du rapporteur.` },
    { done: Boolean(demoReport), label: "URL de démonstration signalée", detail: demoReport ? `Rapport #${demoReport.id} trouvé pour l’URL choisie.` : "Signalez l’URL fictive configurée dans le mode démonstration." },
    { done: demoThresholdReached, label: "Seuil de confirmations atteint", detail: `${demoReport?.confirmations || 0} / ${snapshot?.threshold || 3} confirmations sur ce rapport.` },
    { done: demoReport?.status === STATUS.CONFIRMED_PHISHING, label: "Verdict phishing confirmé", detail: "Le statut du rapport choisi est lu directement depuis le contrat." },
  ];

  return (
    <>
      <PageTitle
        eyebrow="PhishGuard · Sepolia"
        title="Tableau de bord"
        description="Signalez, validez collectivement et consultez les URL suspectes."
        action={<button className="button button-secondary" type="button" onClick={state.refresh} disabled={state.loading}>
          {state.loading ? <LoaderCircle className="spin" size={17} /> : "↻"} Actualiser
        </button>}
      />
      <section className="welcome-panel">
        <div className="welcome-icon"><Shield size={25} aria-hidden="true" /></div>
        <div className="welcome-copy">
          <p className="eyebrow">Votre espace de confiance</p>
          <h2>La vérification est collective.</h2>
          <p>Un signalement seul n’est jamais déclaré comme phishing : plusieurs validateurs indépendants doivent atteindre le seuil du contrat.</p>
        </div>
        {!account
          ? <button className="button button-primary" type="button" onClick={connectWallet}><Wallet size={17} /> Connecter MetaMask</button>
          : <RoleBadge role={role} />}
      </section>
      {isWrongNetwork && (
        <div className="alert alert-warning">
          <strong>Réseau incorrect.</strong> Connectez MetaMask à Sepolia pour agir.
          <button className="button button-secondary" type="button" onClick={switchToSepolia}>Basculer vers Sepolia</button>
        </div>
      )}
      <div className="metrics-grid">
        <MetricCard icon={<Link2 />} label="Signalements" value={snapshot?.reportCount ?? "—"} />
        <MetricCard icon={<LoaderCircle />} label="En validation" value={countByStatus(STATUS.UNDER_REVIEW)} tone="review" />
        <MetricCard icon={<ShieldCheck />} label="Phishing confirmé" value={countByStatus(STATUS.CONFIRMED_PHISHING)} tone="danger" />
        <MetricCard icon={<Users />} label="Validateurs autorisés" value={snapshot?.validators.length ?? "—"} tone="accent" />
      </div>
      <div className="dashboard-grid">
        <SectionCard title="État du réseau et du compte">
          <dl className="detail-list">
            <div><dt>Portefeuille</dt><dd>{account ? <AddressValue address={account} /> : "Non connecté"}</dd></div>
            <div><dt>Réseau MetaMask</dt><dd>{walletChainId === 11155111 ? "Sepolia" : walletChainId ? `Autre réseau (ID ${walletChainId})` : "Non connecté"}</dd></div>
            <div><dt>Rôle</dt><dd><RoleBadge role={role} /></dd></div>
            <div><dt>Seuil requis</dt><dd>{snapshot ? `${snapshot.threshold} confirmations` : "—"}</dd></div>
            <div><dt>Administrateur</dt><dd><AddressValue address={snapshot?.admin} /></dd></div>
          </dl>
          {snapshot?.isAdmin && (
            <p className="notice">L’administrateur ne peut pas confirmer un rapport à lui seul : chaque rapport doit atteindre le seuil de validateurs.</p>
          )}
        </SectionCard>
        <SectionCard title="Guide express · 5 étapes">
          <ol className="checklist compact-checklist">
            {demoSteps.map((step, index) => (
              <li className={step.done ? "is-done" : ""} key={step.label}>
                <span className="check-circle">{step.done ? <Check size={14} /> : index + 1}</span>
                <div><strong>{step.label}</strong><small>{step.detail}</small></div>
                <span className="sr-only">{step.done ? "Terminé" : "À faire"}</span>
              </li>
            ))}
          </ol>
          <button className="button button-quiet" type="button" onClick={() => onNavigate("demo")}>
            Suivre le scénario complet <ChevronRight size={16} />
          </button>
        </SectionCard>
      </div>
      <SectionCard title="Signalements récents">
        {snapshot ? (
          <ReportTable reports={[...reports].sort((a, b) => b.id - a.id).slice(0, 5)} onOpen={(id) => onNavigate("detail", id)} showSearch={false} />
        ) : state.loading ? <LoadingState /> : <ErrorState>{state.refreshError || "Complétez la configuration frontend pour charger les signalements."}</ErrorState>}
      </SectionCard>
    </>
  );
}

function MetricCard({ icon, label, value, tone = "" }) {
  return (
    <article className={`metric-card ${tone ? `metric-${tone}` : ""}`}>
      <span className="metric-icon">{icon}</span>
      <div><span>{label}</span><strong>{value}</strong></div>
    </article>
  );
}

function ReportPage({ state, demoUrl, onOpen, onSetDemoUrl }) {
  const [url, setUrl] = useState(demoUrl);
  const [duplicate, setDuplicate] = useState(null);
  const [checking, setChecking] = useState(false);
  const [localError, setLocalError] = useState("");
  const [newReport, setNewReport] = useState(null);
  const preview = useMemo(() => {
    try {
      return { ...normalizeAndHashUrl(url), error: "" };
    } catch (error) {
      return { normalizedUrl: "", hash: "", error: error.message };
    }
  }, [url]);

  useEffect(() => {
    let active = true;
    if (!preview.hash || !state.snapshot) {
      setDuplicate(null);
      setChecking(false);
      return undefined;
    }
    setChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await state.checkUrlHash(preview.hash);
        if (active) setDuplicate(found);
      } catch (error) {
        if (active) setLocalError(error.message);
      } finally {
        if (active) setChecking(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [preview.hash, state.snapshot, state.checkUrlHash]);

  const submit = async (event) => {
    event.preventDefault();
    setLocalError("");
    setNewReport(null);
    if (preview.error) {
      setLocalError(preview.error);
      return;
    }
    if (duplicate) {
      setLocalError("Cette URL possède déjà un signalement.");
      return;
    }
    const txHash = await state.reportUrl(preview.normalizedUrl);
    if (!txHash) return;
    try {
      const report = await state.checkUrlHash(preview.hash);
      setNewReport(report);
    } catch (error) {
      setLocalError(`La transaction est confirmée, mais la lecture du rapport a échoué : ${error.message}`);
    }
  };

  return (
    <>
      <PageTitle
        eyebrow="Contribution publique"
        title="Signaler une URL"
        description="Le signalement est inscrit sur Sepolia et reste en attente tant que le seuil de validation n’est pas atteint."
      />
      <div className="content-grid">
        <SectionCard title="Adresse suspecte">
          <form onSubmit={submit}>
            <label htmlFor="report-url">URL complète (HTTP ou HTTPS)</label>
            <input
              autoComplete="url"
              id="report-url"
              name="url"
              type="url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                onSetDemoUrl(event.target.value);
                setLocalError("");
              }}
              placeholder="https://portail-factice.universite.example/connexion"
              required
            />
            <div className="info-strip">
              <Shield size={17} />
              Aucun mot de passe ni donnée personnelle ne doit être ajouté dans l’URL.
            </div>
            <div className="preview-box">
              <h3>Aperçu de la normalisation</h3>
              {preview.error ? (
                <ErrorState>{preview.error}</ErrorState>
              ) : (
                <>
                  <dl className="detail-list">
                    <div><dt>URL normalisée</dt><dd className="break-all">{preview.normalizedUrl}</dd></div>
                    <div><dt>Hash keccak256</dt><dd className="break-all"><code>{preview.hash}</code></dd></div>
                  </dl>
                  <p className="muted small-text">Règles identiques au contrat : espaces ASCII supprimés, HTTP(S) absolu, schéma et hôte en minuscules, port par défaut et fragment retirés, chemin et requête conservés.</p>
                </>
              )}
              {checking && <p className="muted">Vérification des doublons sur Sepolia…</p>}
              {duplicate && (
                <div className="alert alert-warning">
                  Cette URL existe déjà. <ReportLink report={duplicate} onOpen={onOpen} />
                </div>
              )}
            </div>
            {localError && <ErrorState>{localError}</ErrorState>}
            {newReport && (
              <div className="alert alert-success">
                Signalement créé avec succès. <ReportLink report={newReport} onOpen={onOpen} />
              </div>
            )}
            {!state.account && <p className="muted">Connectez MetaMask pour signer le signalement. La consultation reste accessible sans portefeuille.</p>}
            {state.isWrongNetwork && <p className="state-error">Passez MetaMask sur Sepolia avant de continuer.</p>}
            <button
              className="button button-primary button-wide"
              type="submit"
              disabled={!preview.hash || checking || Boolean(duplicate) || !state.account || state.isWrongNetwork}
            >
              <Flag size={17} /> Envoyer le signalement
            </button>
          </form>
        </SectionCard>
        <SectionCard title="Avant de signaler">
          <ul className="plain-list">
            <li>Copiez l’adresse suspecte sans l’ouvrir.</li>
            <li>Un signalement ne signifie pas que l’URL est déjà confirmée comme malveillante.</li>
            <li>Les confirmations doivent venir de validateurs distincts du rapporteur.</li>
            <li>Les frais Sepolia sont payés par MetaMask au moment de la signature.</li>
          </ul>
        </SectionCard>
      </div>
    </>
  );
}

function ReportsPage({ state, onOpen }) {
  return (
    <>
      <PageTitle
        eyebrow="Registre public"
        title="Signalements"
        description="Tous les rapports inscrits sur la blockchain, avec leur statut et l’avancement des validations."
        action={<button className="button button-secondary" type="button" onClick={state.refresh} disabled={state.loading}>↻ Actualiser</button>}
      />
      <SectionCard title="Registre des rapports">
        {state.loading && !state.snapshot
          ? <LoadingState />
          : !state.snapshot
            ? <ErrorState>{state.refreshError || "Complétez la configuration frontend pour charger le registre."}</ErrorState>
            : <ReportTable reports={state.snapshot.reports} onOpen={onOpen} />}
      </SectionCard>
    </>
  );
}

function ReportDetailPage({ state, reportId, onBack }) {
  const report = state.reportById(reportId);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    setHistoryError("");
    state.loadHistory(reportId)
      .then((items) => { if (active) setHistory(items); })
      .catch((error) => { if (active) setHistoryError(error.message); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [reportId, state.loadHistory]);

  if (!report) {
    return (
      <>
        <PageTitle eyebrow="Détail" title={`Signalement #${reportId}`} />
        {state.loading ? <LoadingState /> : <ErrorState>{state.refreshError || "Signalement introuvable. Actualisez les données du registre."}</ErrorState>}
        <button className="button button-secondary" type="button" onClick={onBack}>Retour aux signalements</button>
      </>
    );
  }

  const reason = getConfirmationBlockReason({
    account: state.account,
    isValidator: state.isValidator,
    reporter: report.reporter,
    alreadyConfirmed: report.alreadyConfirmed,
    status: report.status,
  });
  const progress = Math.min(100, Math.round((report.confirmations / Math.max(1, state.snapshot?.threshold || 1)) * 100));

  return (
    <>
      <PageTitle
        eyebrow="Détail du rapport"
        title={`Signalement #${report.id}`}
        description={report.url}
        action={<button className="button button-secondary" type="button" onClick={onBack}>← Retour</button>}
      />
      {report.status === STATUS.CONFIRMED_PHISHING && (
        <div className="warning-panel" role="alert">
          <ShieldCheck size={24} />
          <div><strong>Phishing confirmé</strong><p>Plusieurs validateurs ont atteint le seuil du contrat. N’ouvrez pas cette URL.</p></div>
        </div>
      )}
      <div className="dashboard-grid">
        <SectionCard title="Informations du signalement">
          <dl className="detail-list">
            <div><dt>URL normalisée</dt><dd className="break-all">{report.url}</dd></div>
            <div><dt>Hash keccak256</dt><dd className="break-all code-value">{report.hash}<CopyValue value={report.hash} label="Copier" /></dd></div>
            <div><dt>Rapporteur</dt><dd><AddressValue address={report.reporter} /></dd></div>
            <div><dt>Statut</dt><dd><StatusBadge status={report.status} /></dd></div>
            <div><dt>Créé (UTC)</dt><dd>{formatDate(report.createdAt)}</dd></div>
            <div><dt>Transaction de création</dt><dd>{report.transactionHash ? <TxLink hash={report.transactionHash} /> : "Lien indisponible dans les logs configurés"}</dd></div>
          </dl>
        </SectionCard>
        <SectionCard title="Avancement des confirmations">
          <div className="progress-summary"><strong>{report.confirmations}</strong><span> / {state.snapshot?.threshold ?? "—"} confirmations requises</span></div>
          <div className="progress-track" role="progressbar" aria-label="Progression des confirmations" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
            <span style={{ width: `${progress}%` }} />
          </div>
          <p className="muted">Le premier validateur place le rapport en cours d’examen. Seul le seuil prévu par le contrat peut le confirmer.</p>
          <h3>Validateurs ayant confirmé</h3>
          {report.confirmingValidators.length ? (
            <ul className="validator-list">
              {report.confirmingValidators.map((address) => <li key={address}><AddressValue address={address} /></li>)}
            </ul>
          ) : <EmptyState>Aucun validateur n’a encore confirmé ce rapport.</EmptyState>}
          {state.isAdmin && <p className="notice">Être administrateur ne permet pas de confirmer directement un rapport. Une confirmation compte uniquement si le compte est autorisé comme validateur.</p>}
          <ValidatorConfirmation
            account={state.account}
            isValidator={state.isValidator}
            reporter={report.reporter}
            alreadyConfirmed={report.alreadyConfirmed}
            status={report.status}
            busy={state.transaction?.state === "waiting" || state.transaction?.state === "confirming"}
            onConfirm={() => state.confirmReport(report.id)}
          />
          {reason && !state.account && <p className="muted">{reason}</p>}
        </SectionCard>
      </div>
      <SectionCard title="Historique des changements de statut">
        {historyLoading ? <LoadingState /> : historyError ? <ErrorState>{historyError}</ErrorState> : history.length ? (
          <ol className="history-list">
            {history.map((item, index) => (
              <li key={`${item.changedAt}-${index}`}>
                <span className="history-dot" />
                <div>
                  <strong>{STATUS_LABELS[item.oldStatus] || "Inconnu"} <ChevronRight size={14} /> {STATUS_LABELS[item.newStatus] || "Inconnu"}</strong>
                  <p>Par <AddressValue address={item.changedBy} /> · {formatDate(item.changedAt)}</p>
                  {item.transactionHash ? <TxLink hash={item.transactionHash} /> : <span className="muted small-text">Transaction introuvable dans les logs disponibles; l’entrée d’historique on-chain est conservée.</span>}
                </div>
              </li>
            ))}
          </ol>
        ) : <EmptyState>L’historique du contrat ne contient aucun changement.</EmptyState>}
      </SectionCard>
    </>
  );
}

function ValidatorPage({ state, onOpen }) {
  const reports = state.snapshot?.reports || [];
  const waiting = reports.filter((report) => report.status === STATUS.REPORTED || report.status === STATUS.UNDER_REVIEW);
  const visible = waiting;
  return (
    <>
      <PageTitle
        eyebrow="Validation collective"
        title="Panneau validateur"
        description="Examinez les rapports en attente et confirmez-les uniquement après vérification indépendante."
        action={<button className="button button-secondary" type="button" onClick={state.refresh} disabled={state.loading}>↻ Actualiser</button>}
      />
      {!state.isValidator && (
        <div className="alert alert-info">
          <strong>Mode lecture seule.</strong> {state.account ? "Ce compte n’est pas autorisé comme validateur." : "Connectez MetaMask avec un compte validateur pour confirmer."}
          {state.snapshot?.isAdmin && <p>L’administrateur n’est pas automatiquement validateur. Il peut l’ajouter depuis le panneau administrateur.</p>}
        </div>
      )}
      <SectionCard title={`Rapports ouverts (${visible.length})`}>
        {!state.snapshot ? state.loading ? <LoadingState /> : <ErrorState>{state.refreshError || "Les rapports ne sont pas disponibles."}</ErrorState> : !visible.length ? (
          <EmptyState>Aucun rapport n’attend de confirmation.</EmptyState>
        ) : (
          <div className="validator-cards">
            {visible.map((report) => {
              const reason = getConfirmationBlockReason({
                account: state.account,
                isValidator: state.isValidator,
                reporter: report.reporter,
                alreadyConfirmed: report.alreadyConfirmed,
                status: report.status,
              });
              return (
                <article className="validator-card" key={report.id}>
                  <div className="validator-card-top">
                    <button className="text-button" type="button" onClick={() => onOpen(report.id)}>Signalement #{report.id}</button>
                    <StatusBadge status={report.status} />
                  </div>
                  <p className="url-break">{report.url}</p>
                  <p className="muted">{report.confirmations} / {state.snapshot.threshold} confirmations · rapporteur <AddressValue address={report.reporter} /></p>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={Boolean(reason) || state.transaction?.state === "waiting"}
                    onClick={() => state.confirmReport(report.id)}
                    aria-describedby={`validator-reason-${report.id}`}
                  >
                    Confirmer
                  </button>
                  <p className="muted small-text" id={`validator-reason-${report.id}`}>
                    {reason || "Vérifiez l’URL avant de confirmer."}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </SectionCard>
    </>
  );
}

function AdminPage({ state }) {
  const [address, setAddress] = useState("");
  const [formError, setFormError] = useState("");
  const validators = state.snapshot?.validators || [];
  const submit = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!isAddress(address) || address.toLowerCase() === "0x0000000000000000000000000000000000000000") {
      setFormError("Saisissez une adresse Ethereum valide et différente de l’adresse nulle.");
      return;
    }
    if (!window.confirm(`Autoriser ${address} comme validateur PhishGuard ?`)) {
      return;
    }
    const added = await state.manageValidator(address, true);
    if (added) setAddress("");
  };
  const remove = (validator) => {
    if (window.confirm(`Retirer ${validator} de la liste des validateurs ?`)) {
      state.manageValidator(validator, false);
    }
  };

  return (
    <>
      <PageTitle
        eyebrow="Gestion des accès"
        title="Panneau administrateur"
        description="Gérez les adresses autorisées. Les décisions de phishing restent collectives."
      />
      {!state.isAdmin && (
        <div className="alert alert-info">
          <strong>Actions réservées à l’administrateur.</strong> {state.account ? "Le compte connecté ne correspond pas à l’administrateur du contrat." : "Connectez MetaMask avec le compte administrateur."}
        </div>
      )}
      <div className="dashboard-grid">
        <SectionCard title="Validateurs autorisés">
          {!state.snapshot ? state.loading ? <LoadingState /> : <ErrorState>{state.refreshError || "Liste indisponible."}</ErrorState> : !validators.length ? (
            <EmptyState>Aucun validateur n’est actuellement autorisé.</EmptyState>
          ) : (
            <ul className="admin-validator-list">
              {validators.map((validator) => (
                <li key={validator}>
                  <AddressValue address={validator} />
                  <button className="button button-danger-outline" type="button" disabled={!state.isAdmin} onClick={() => remove(validator)}>
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard title="Ajouter un validateur">
          <form onSubmit={submit}>
            <label htmlFor="validator-address">Adresse publique Ethereum</label>
            <input
              id="validator-address"
              inputMode="text"
              autoComplete="off"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="0x…"
              required
              aria-describedby="validator-help"
            />
            <p className="muted" id="validator-help">Vérifiez l’adresse avec le propriétaire du portefeuille. Ne demandez jamais sa clé privée ou phrase de récupération.</p>
            {formError && <ErrorState>{formError}</ErrorState>}
            <button className="button button-primary" type="submit" disabled={!state.isAdmin || !address.trim()}>
              Ajouter le validateur
            </button>
            {!state.isAdmin && <p className="muted small-text">Seul l’administrateur peut modifier cette liste.</p>}
          </form>
        </SectionCard>
      </div>
      <div className="notice-block">
        <ShieldCheck size={20} />
        <div>
          <strong>Seuil de confirmation : {state.snapshot ? state.snapshot.threshold : "—"}</strong>
          <p>Ce panneau affiche le seuil du contrat. L’administrateur ne peut jamais définir seul le statut « phishing confirmé »; chaque rapport doit recevoir {state.snapshot?.threshold ?? "plusieurs"} confirmations de validateurs autorisés et distincts.</p>
        </div>
      </div>
    </>
  );
}

function CheckPage({ state, onOpen }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [normalizedUrl, setNormalizedUrl] = useState("");
  const [searched, setSearched] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setResult(null);
    setSearched(false);
    let normalized;
    try {
      normalized = normalizeAndHashUrl(url);
    } catch (caught) {
      setError(caught.message);
      return;
    }
    setNormalizedUrl(normalized.normalizedUrl);
    setChecking(true);
    try {
      setResult(await state.checkUrlHash(normalized.hash));
      setSearched(true);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <PageTitle
        eyebrow="Consultation publique"
        title="Vérifier une URL"
        description="La consultation utilise le RPC Sepolia et fonctionne sans connecter de portefeuille."
      />
      <div className="content-grid">
        <SectionCard title="Rechercher une adresse">
          <form onSubmit={submit}>
            <label htmlFor="check-url">URL à vérifier</label>
            <input id="check-url" type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://exemple.org/" required />
            <button className="button button-primary" type="submit" disabled={checking || !url.trim()}>
              {checking ? <><LoaderCircle className="spin" size={17} /> Vérification…</> : <><FileSearch size={17} /> Vérifier sur Sepolia</>}
            </button>
          </form>
          {error && <ErrorState>{error}</ErrorState>}
          {normalizedUrl && <p className="muted">URL normalisée : <code className="break-all">{normalizedUrl}</code></p>}
        </SectionCard>
        <SectionCard title="Verdict">
          {checking ? <LoadingState label="Lecture du contrat sur Sepolia…" /> : !searched ? (
            <EmptyState>Saisissez une URL pour consulter son statut on-chain.</EmptyState>
          ) : result === null ? (
            <div className="verdict verdict-unknown"><span className="status-badge">Inconnue</span><h3>Aucun signalement connu</h3><p>L’URL ne correspond à aucun hash enregistré dans le registre PhishGuard.</p></div>
          ) : result.status === STATUS.CONFIRMED_PHISHING ? (
            <div className="warning-panel" role="alert">
              <ShieldCheck size={28} />
              <div><strong>PHISHING CONFIRMÉ — NE VISITEZ PAS CETTE URL</strong><p>Ce signalement a atteint le seuil de validation. <ReportLink report={result} onOpen={onOpen} /></p></div>
            </div>
          ) : result.status === STATUS.UNDER_REVIEW ? (
            <div className="verdict verdict-review"><StatusBadge status={result.status} /><h3>Prudence recommandée</h3><p>{result.confirmations} / {result.threshold} confirmations. L’URL est examinée, mais le seuil de confirmation n’est pas atteint.</p><ReportLink report={result} onOpen={onOpen} /></div>
          ) : result.status === STATUS.REPORTED ? (
            <div className="verdict verdict-reported"><StatusBadge status={result.status} /><h3>Signalée, non confirmée</h3><p>Un rapport existe; cela ne signifie pas que l’URL a été confirmée comme phishing.</p><ReportLink report={result} onOpen={onOpen} /></div>
          ) : (
            <div className="verdict verdict-unknown"><span className="status-badge">Inconnue</span><h3>Aucun signalement connu</h3><p>L’URL ne correspond à aucun hash enregistré dans le registre PhishGuard.</p></div>
          )}
        </SectionCard>
      </div>
    </>
  );
}

function DemoPage({ state, demoUrl, onSetDemoUrl, onNavigate, onOpen }) {
  const [demoResult, setDemoResult] = useState(null);
  const [demoError, setDemoError] = useState("");
  const [checking, setChecking] = useState(false);
  const [demoHash, setDemoHash] = useState("");
  let urlError = "";
  try {
    if (demoUrl.trim()) {
      // Validation and hashing follow the exact contract canonicalization.
      normalizeAndHashUrl(demoUrl);
    }
  } catch (error) {
    urlError = error.message;
  }
  const preview = useMemo(() => {
    try {
      return normalizeAndHashUrl(demoUrl);
    } catch {
      return null;
    }
  }, [demoUrl]);

  useEffect(() => {
    let active = true;
    if (!preview) {
      setDemoResult(null);
      setDemoHash("");
      setDemoError("");
      setChecking(false);
      return undefined;
    }
    setDemoHash(preview.hash);
    setChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        const report = await state.checkUrlHash(preview.hash);
        if (active) {
          setDemoResult(report);
          setDemoError("");
        }
      } catch (error) {
        if (active) setDemoError(error.message);
      } finally {
        if (active) setChecking(false);
      }
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [preview, state.checkUrlHash]);

  const report = demoResult;
  const nextValidator = report && state.snapshot?.validators.find((validator) => (
    validator.toLowerCase() !== state.snapshot?.admin?.toLowerCase()
    && validator.toLowerCase() !== report.reporter.toLowerCase()
    && !report.confirmingValidators.some((confirmed) => confirmed.toLowerCase() === validator.toLowerCase())
  ));
  const adminIsConnected = state.account && state.snapshot?.admin
    && state.account.toLowerCase() === state.snapshot.admin.toLowerCase()
    && !state.isWrongNetwork;
  const confirmationsDone = Boolean(report && report.confirmations >= (state.snapshot?.threshold || 3));
  const steps = [
    {
      title: "Connecter le compte administrateur",
      done: Boolean(adminIsConnected),
      account: state.snapshot?.admin,
      detail: "Connectez dans MetaMask le compte administrateur du contrat ThreatValidation, sur Sepolia.",
      page: null,
    },
    {
      title: "Ajouter trois validateurs",
      done: (state.snapshot?.validators.length || 0) >= 3,
      account: state.snapshot?.admin,
      detail: `${state.snapshot?.validators.length || 0} / 3 adresses autorisées. Le compte administrateur peut gérer la liste.`,
      page: "admin",
    },
    {
      title: "Signaler le faux portail universitaire",
      done: Boolean(report),
      account: report?.reporter,
      detail: report ? `Rapport #${report.id} enregistré et visible dans le registre.` : "Utilisez une URL fictive se terminant par .example; ne visitez pas cette adresse.",
      page: "report",
    },
    {
      title: `Atteindre le seuil de ${state.snapshot?.threshold || 3} confirmations`,
      done: confirmationsDone,
      account: nextValidator || "Choisir un validateur autorisé différent du rapporteur",
      detail: report ? `${report.confirmations} / ${state.snapshot?.threshold || 3} confirmations. Chaque MetaMask doit utiliser une adresse de validateur différente.` : "Après le signalement, passez successivement aux comptes validateurs.",
      page: "validator",
    },
    {
      title: "Vérifier le verdict on-chain",
      done: Boolean(report && report.status === STATUS.CONFIRMED_PHISHING),
      account: "N’importe quel compte (lecture seule)",
      detail: report?.status === STATUS.CONFIRMED_PHISHING ? "Le contrat affiche Phishing confirmé; le bandeau rouge s’affiche dans Vérifier une URL." : "La recherche ci-dessous lit déjà le statut du contrat sans connexion wallet.",
      page: "check",
    },
  ];

  return (
    <>
      <PageTitle
        eyebrow="Parcours guidé"
        title="Démonstration PhishGuard"
        description="Scénario universitaire fictif : un étudiant signale un faux portail, trois validateurs vérifient le rapport, puis chacun peut consulter le verdict."
      />
      <SectionCard title="URL fictive du scénario">
        <label htmlFor="demo-url">Adresse de démonstration (domaine réservé .example)</label>
        <div className="inline-form">
          <input id="demo-url" type="url" value={demoUrl} onChange={(event) => onSetDemoUrl(event.target.value)} />
          <button className="button button-secondary" type="button" onClick={() => onNavigate("check")}>Ouvrir la vérification</button>
        </div>
        {urlError && <ErrorState>{urlError}</ErrorState>}
        {preview && <p className="muted small-text">Normalisée : <code className="break-all">{preview.normalizedUrl}</code> · hash <code>{shortHash(demoHash)}</code></p>}
        {checking && <p className="muted">Recherche du rapport sur Sepolia…</p>}
        {demoError && <ErrorState>{demoError}</ErrorState>}
      </SectionCard>
      <SectionCard title="Checklist on-chain · 5 étapes">
        <ol className="demo-checklist">
          {steps.map((step, index) => (
            <li key={step.title} className={step.done ? "is-done" : ""}>
              <span className="check-circle">{step.done ? <Check size={16} /> : index + 1}</span>
              <div className="demo-step-content">
                <div className="demo-step-heading">
                  <h3>{step.title}</h3>
                  <span className={step.done ? "step-state complete" : "step-state"}>{step.done ? "Terminé" : "À faire"}</span>
                </div>
                <p>{step.detail}</p>
                <p className="demo-account"><strong>Compte MetaMask à utiliser :</strong> <AddressValue address={step.account} /></p>
                {step.page && <button className="text-button" type="button" onClick={() => onNavigate(step.page, report?.id)}>Ouvrir cette étape <ChevronRight size={15} /></button>}
              </div>
            </li>
          ))}
        </ol>
        <p className="notice">Aucune action n’est envoyée automatiquement. Chaque transaction doit être initiée et signée manuellement dans MetaMask.</p>
      </SectionCard>
    </>
  );
}

function TxLink({ hash }) {
  return (
    <a className="tx-link" href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" rel="noreferrer">
      {shortHash(hash)} <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}

export default function App() {
  const state = usePhishGuard();
  const [activePage, setActivePage] = useState("home");
  const [detailReportId, setDetailReportId] = useState(null);
  const [demoUrl, setDemoUrl] = useState(() => localStorage.getItem("phishguard-demo-url") || "https://portail-factice.universite.example/connexion");

  const navigate = (page, reportId = null) => {
    if (page === "detail") {
      setDetailReportId(reportId);
      setActivePage("detail");
    } else {
      setActivePage(page);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const updateDemoUrl = (value) => {
    setDemoUrl(value);
    localStorage.setItem("phishguard-demo-url", value);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); navigate("home"); }}>
          <span className="brand-mark"><ShieldCheck size={23} /></span>
          <span><strong>PhishGuard</strong><small>Protection collaborative</small></span>
        </a>
        <nav className="main-nav" aria-label="Navigation principale">
          <p className="nav-heading">ESPACE</p>
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              className={`nav-item ${activePage === id || (activePage === "detail" && id === "reports") ? "active" : ""}`}
              key={id}
              type="button"
              aria-current={activePage === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={18} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="network-dot" />
          <span>Sepolia · lecture publique</span>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="mobile-brand"><ShieldCheck size={20} /> PhishGuard</div>
          <div className="topbar-status">
            <span className={`network-pill ${state.isWrongNetwork ? "network-warning" : ""}`}><span className="network-dot" />{state.account ? state.walletChainId === 11155111 ? "Sepolia" : `Réseau ${state.walletChainId || "?"}` : "Lecture publique"}</span>
            {state.account ? (
              <button className="account-button" type="button" title={state.account}>
                <Wallet size={16} /><span>{state.account.slice(0, 6)}…{state.account.slice(-4)}</span><RoleBadge role={state.role} />
              </button>
            ) : (
              <button className="button button-primary button-small" type="button" onClick={state.connectWallet}><Wallet size={16} /> Connecter MetaMask</button>
            )}
          </div>
        </header>
        <main className="main-content">
          {state.configErrors.length > 0 && (
            <div className="alert alert-error">
              <strong>Configuration frontend incomplète.</strong>
              <p>Renseignez ces variables dans frontend/.env à partir de frontend/.env.example : {state.configErrors.join(", ")}.</p>
              <p>Le fichier .env reste local et ne doit pas être partagé.</p>
            </div>
          )}
          {state.walletError && <div className="alert alert-error" role="alert">{state.walletError}</div>}
          {state.refreshError && <div className="alert alert-error" role="alert">{state.refreshError}</div>}
          {state.isWrongNetwork && <div className="alert alert-warning" role="alert">
            MetaMask n’est pas sur Sepolia.
            <button className="button button-secondary button-small" type="button" onClick={state.switchToSepolia}>Basculer vers Sepolia</button>
          </div>}
          <TransactionStatus transaction={state.transaction} onDismiss={state.clearTransaction} />
          {activePage === "home" && <Dashboard state={state} demoUrl={demoUrl} onNavigate={navigate} />}
          {activePage === "report" && <ReportPage state={state} demoUrl={demoUrl} onOpen={(id) => navigate("detail", id)} onSetDemoUrl={updateDemoUrl} />}
          {activePage === "reports" && <ReportsPage state={state} onOpen={(id) => navigate("detail", id)} />}
          {activePage === "detail" && <ReportDetailPage state={state} reportId={detailReportId} onBack={() => navigate("reports")} />}
          {activePage === "validator" && <ValidatorPage state={state} onOpen={(id) => navigate("detail", id)} />}
          {activePage === "admin" && <AdminPage state={state} />}
          {activePage === "check" && <CheckPage state={state} onOpen={(id) => navigate("detail", id)} />}
          {activePage === "demo" && <DemoPage state={state} demoUrl={demoUrl} onSetDemoUrl={updateDemoUrl} onNavigate={navigate} onOpen={(id) => navigate("detail", id)} />}
        </main>
        <footer className="app-footer">
          <span>PhishGuard · Application de démonstration universitaire</span>
          <span>Sepolia · données publiques · aucun secret demandé</span>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Navigation mobile">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={activePage === id ? "active" : ""} onClick={() => navigate(id)} aria-label={label}>
            <Icon size={19} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

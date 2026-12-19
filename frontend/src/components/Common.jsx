import { useState } from "react";
import { STATUS, STATUS_LABELS } from "../lib/chain";

export function StatusBadge({ status }) {
  const className = status === STATUS.CONFIRMED_PHISHING
    ? "status-badge status-danger"
    : status === STATUS.UNDER_REVIEW
      ? "status-badge status-review"
      : status === STATUS.REPORTED
        ? "status-badge status-reported"
        : "status-badge";
  return <span className={className}>{STATUS_LABELS[status] || "Inconnu"}</span>;
}

export function RoleBadge({ role }) {
  return <span className="role-badge">{role}</span>;
}

export function TransactionStatus({ transaction, onDismiss }) {
  if (!transaction) {
    return null;
  }
  const labels = {
    waiting: "En attente de votre signature dans MetaMask",
    sent: "Transaction envoyée",
    confirming: "Confirmation sur Sepolia en cours",
    done: "Transaction confirmée",
    error: "Transaction échouée",
  };
  const isError = transaction.state === "error";
  const isComplete = transaction.state === "done";
  const steps = [
    ["waiting", "Signature"],
    ["sent", "Envoyée"],
    ["confirming", "Confirmation"],
    ["done", "Terminée"],
  ];
  const stateOrder = { waiting: 0, sent: 1, confirming: 2, done: 3 };
  const reached = transaction.state === "error"
    ? (transaction.lastProgress ?? -1)
    : stateOrder[transaction.state] ?? -1;
  return (
    <section
      className={`transaction-status ${isError ? "alert-error" : isComplete ? "alert-success" : "alert-info"}`}
      aria-live="polite"
      aria-label="État de la transaction"
    >
      <div>
        <strong>{transaction.label}: {labels[transaction.state] || "En cours"}</strong>
        <ol className="transaction-steps">
          {steps.map(([step, title], index) => (
            <li
              className={index < reached ? "step-done" : index === reached && !isError ? "step-active" : ""}
              key={step}
              aria-current={index === reached && !isError ? "step" : undefined}
            >
              <span>{index < reached ? "✓" : index + 1}</span>{title}
            </li>
          ))}
          {isError && <li className="step-failed" aria-current="step"><span>!</span>Échec</li>}
        </ol>
        {transaction.hash && (
          <a
            href={`https://sepolia.etherscan.io/tx/${transaction.hash}`}
            target="_blank"
            rel="noreferrer"
          >
            Voir sur Etherscan
          </a>
        )}
        {transaction.message && <p>{transaction.message}</p>}
      </div>
      {onDismiss && (
        <button className="icon-button" type="button" onClick={onDismiss} aria-label="Masquer l’état">
          ×
        </button>
      )}
    </section>
  );
}

export function CopyValue({ value, label = "Copier" }) {
  const [copyError, setCopyError] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyError("");
    } catch (error) {
      setCopyError(`Copie impossible : ${error?.message || "autorisez l’accès au presse-papiers."}`);
    }
  };
  return (
    <span className="copy-control">
      <button className="text-button" type="button" onClick={copy} aria-label={`${label} ${value}`}>
        {label}
      </button>
      {copyError && <span className="copy-error" role="alert">{copyError}</span>}
    </span>
  );
}

export function LoadingState({ label = "Chargement des données…" }) {
  return <p className="state-message" role="status">{label}</p>;
}

export function EmptyState({ children }) {
  return <p className="state-message">{children}</p>;
}

export function ErrorState({ children }) {
  return <p className="state-message state-error" role="alert">{children}</p>;
}

export function AddressValue({ address }) {
  if (!address) {
    return <span className="muted">—</span>;
  }
  return (
    <span className="address-value">
      <code title={address}>{address}</code>
      <CopyValue value={address} />
    </span>
  );
}

export function formatDate(timestamp) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(timestamp * 1000));
}

export function shortHash(hash) {
  return hash ? `${hash.slice(0, 10)}…${hash.slice(-8)}` : "—";
}

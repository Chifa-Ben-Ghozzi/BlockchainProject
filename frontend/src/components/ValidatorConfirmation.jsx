import { getConfirmationBlockReason } from "../lib/roles";

export function ValidatorConfirmation({
  account,
  isValidator,
  reporter,
  alreadyConfirmed,
  status,
  onConfirm,
  busy = false,
}) {
  const reason = getConfirmationBlockReason({
    account,
    isValidator,
    reporter,
    alreadyConfirmed,
    status,
  });
  const disabled = Boolean(reason) || busy;

  return (
    <div className="action-explanation">
      <button
        className="button button-primary"
        type="button"
        disabled={disabled}
        onClick={onConfirm}
        aria-describedby="confirmation-explanation"
      >
        {busy ? "Confirmation en cours…" : "Confirmer le signalement"}
      </button>
      <p className="muted" id="confirmation-explanation">
        {reason || "Votre compte apportera une confirmation parmi le seuil requis."}
      </p>
    </div>
  );
}

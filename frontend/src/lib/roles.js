export function deriveRole({ account, isAdmin, isValidator, hasReported }) {
  if (!account) {
    return "Visiteur";
  }
  if (isAdmin && isValidator) {
    return "Administrateur et validateur";
  }
  if (isAdmin) {
    return "Administrateur";
  }
  if (isValidator) {
    return "Validateur";
  }
  return hasReported ? "Rapporteur" : "Visiteur / rapporteur";
}

export function getConfirmationBlockReason({
  account,
  isValidator,
  reporter,
  alreadyConfirmed,
  status,
}) {
  if (!account) {
    return "Connectez MetaMask pour confirmer un signalement.";
  }
  if (reporter && account.toLowerCase() === reporter.toLowerCase()) {
    return "Le rapporteur ne peut pas confirmer son propre signalement.";
  }
  if (alreadyConfirmed) {
    return "Ce compte a déjà confirmé ce signalement.";
  }
  if (!isValidator) {
    return "Ce compte n’est pas autorisé comme validateur.";
  }
  if (status === 3) {
    return "Ce signalement est déjà confirmé.";
  }
  if (status !== 1 && status !== 2) {
    return "Ce signalement n’est pas ouvert aux confirmations.";
  }
  return "";
}

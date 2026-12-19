export function translateContractError(error) {
  const code = error?.code;
  const details = [
    error?.reason,
    error?.shortMessage,
    error?.info?.error?.message,
    error?.data?.message,
    error?.message,
  ].filter(Boolean).join(" ").toLowerCase();

  if (code === "ACTION_REJECTED" || code === 4001 || details.includes("user rejected")) {
    return "La demande a été refusée dans MetaMask.";
  }
  if (code === "INSUFFICIENT_FUNDS" || details.includes("insufficient funds")) {
    return "Le compte ne dispose pas d’assez d’ETH Sepolia pour payer les frais de gas.";
  }
  if (details.includes("url already reported")) {
    return "Cette URL a déjà été signalée. Ouvrez le rapport existant.";
  }
  if (details.includes("not an authorized validator")) {
    return "Votre compte n’est pas autorisé comme validateur.";
  }
  if (details.includes("reporter cannot validate own report")) {
    return "Le rapporteur ne peut pas confirmer son propre signalement.";
  }
  if (details.includes("already confirmed this report")) {
    return "Vous avez déjà confirmé ce signalement.";
  }
  if (details.includes("report is not open for confirmation")) {
    return "Ce signalement n’accepte plus de confirmations.";
  }
  if (details.includes("already a validator")) {
    return "Cette adresse est déjà autorisée comme validateur.";
  }
  if (details.includes("not a validator")) {
    return "Cette adresse n’est pas actuellement autorisée comme validateur.";
  }
  if (details.includes("not admin")) {
    return "Cette action est réservée à l’administrateur du contrat.";
  }
  if (details.includes("threshold must be at least 2")) {
    return "Le seuil de validation ne peut pas être inférieur à deux.";
  }
  if (details.includes("wrong network") || details.includes("chain mismatch")) {
    return "MetaMask doit être connecté au réseau Sepolia.";
  }
  if (details.includes("invalid address")) {
    return "L’adresse Ethereum saisie est invalide.";
  }
  const detail = error?.reason || error?.shortMessage;
  return detail
    ? `La transaction a échoué : ${detail}`
    : "La transaction a échoué. Vérifiez le réseau, le compte et les détails de l’erreur.";
}

import { getAddress, isAddress } from "ethers";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { APP_CONFIG, getConfigErrors, SEPOLIA_CHAIN_ID, SEPOLIA_CHAIN_ID_HEX } from "./lib/config";
import {
  createReadProvider,
  fetchSnapshot,
  findReportByHash,
  loadReportHistory,
  sendWithMetaMask,
} from "./lib/chain";
import { translateContractError } from "./lib/errors";
import { deriveRole } from "./lib/roles";

const configErrors = getConfigErrors();

export function usePhishGuard() {
  const provider = useMemo(
    () => configErrors.length === 0 ? createReadProvider(APP_CONFIG.rpcUrl) : null,
    []
  );
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [walletError, setWalletError] = useState("");
  const [account, setAccount] = useState("");
  const [walletChainId, setWalletChainId] = useState(null);
  const [transaction, setTransaction] = useState(null);
  const refreshRequest = useRef(0);

  const refresh = useCallback(async () => {
    if (!provider) {
      return;
    }
    const requestId = ++refreshRequest.current;
    setLoading(true);
    setRefreshError("");
    try {
      const current = await fetchSnapshot(provider, APP_CONFIG, account);
      if (requestId === refreshRequest.current) {
        setSnapshot(current);
      }
    } catch (error) {
      if (requestId === refreshRequest.current) {
        setRefreshError(
          error?.message?.startsWith("L’URL RPC configurée")
            ? error.message
            : `Impossible de charger les données Sepolia. ${error?.message || ""}`.trim()
        );
      }
    } finally {
      if (requestId === refreshRequest.current) {
        setLoading(false);
      }
    }
  }, [provider, account]);

  useEffect(() => {
    if (!window.ethereum || window.ethereum.isMetaMask !== true) {
      return undefined;
    }
    const ethereum = window.ethereum;
    let active = true;
    const readInitialWalletState = async () => {
      try {
        const [chainId, accounts] = await Promise.all([
          ethereum.request({ method: "eth_chainId" }),
          ethereum.request({ method: "eth_accounts" }),
        ]);
        if (active) {
          setWalletChainId(Number.parseInt(chainId, 16));
          setAccount(accounts[0] || "");
        }
      } catch (error) {
        if (active) {
          setWalletError(`Impossible de lire MetaMask. ${error?.message || ""}`.trim());
        }
      }
    };
    const onAccountsChanged = (accounts) => {
      setAccount(accounts[0] || "");
      setWalletError("");
    };
    const onChainChanged = (chainId) => {
      setWalletChainId(Number.parseInt(chainId, 16));
      setWalletError("");
    };

    readInitialWalletState();
    ethereum.on("accountsChanged", onAccountsChanged);
    ethereum.on("chainChanged", onChainChanged);
    return () => {
      active = false;
      ethereum.removeListener?.("accountsChanged", onAccountsChanged);
      ethereum.removeListener?.("chainChanged", onChainChanged);
    };
  }, []);

  useEffect(() => {
    refresh();
    const interval = window.setInterval(refresh, 45000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const connectWallet = useCallback(async () => {
    if (!window.ethereum || window.ethereum.isMetaMask !== true) {
      setWalletError("Installez MetaMask pour connecter un compte et signer des transactions.");
      return;
    }
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      setAccount(accounts[0] || "");
      setWalletError("");
      const chainId = await window.ethereum.request({ method: "eth_chainId" });
      setWalletChainId(Number.parseInt(chainId, 16));
    } catch (error) {
      setWalletError(translateContractError(error));
    }
  }, []);

  const switchToSepolia = useCallback(async () => {
    if (!window.ethereum || window.ethereum.isMetaMask !== true) {
      setWalletError("Installez MetaMask pour changer de réseau.");
      return;
    }
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
      });
    } catch (error) {
      if (error?.code !== 4902) {
        setWalletError(translateContractError(error));
        return;
      }
      try {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: SEPOLIA_CHAIN_ID_HEX,
            chainName: "Sepolia",
            nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: [APP_CONFIG.rpcUrl],
            blockExplorerUrls: ["https://sepolia.etherscan.io"],
          }],
        });
      } catch (addError) {
        setWalletError(translateContractError(addError));
      }
    }
  }, []);

  const runTransaction = useCallback(async (label, action) => {
    if (!account) {
      setTransaction({
        state: "error",
        label,
        message: "Connectez MetaMask avant d’envoyer une transaction.",
      });
      return "";
    }
    let lastProgress = 0;
    setTransaction({ state: "waiting", label, lastProgress });
    try {
      const tx = await sendWithMetaMask(APP_CONFIG, account, action);
      lastProgress = 1;
      setTransaction({ state: "sent", label, hash: tx.hash, lastProgress });
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      lastProgress = 2;
      setTransaction({ state: "confirming", label, hash: tx.hash, lastProgress });
      const receipt = await tx.wait();
      if (!receipt || receipt.status !== 1) {
        throw new Error("La transaction a été minée avec un statut d’échec.");
      }
      lastProgress = 3;
      setTransaction({ state: "done", label, hash: tx.hash, lastProgress });
      await refresh();
      return tx.hash;
    } catch (error) {
      setTransaction({
        state: "error",
        label,
        lastProgress,
        message: error?.message?.startsWith("MetaMask")
          ? error.message
          : translateContractError(error),
      });
      return "";
    }
  }, [account, refresh]);

  const reportUrl = useCallback((url) => runTransaction(
    "Signalement",
    ({ registry }) => registry.reportUrl(url)
  ), [runTransaction]);

  const confirmReport = useCallback((reportId) => runTransaction(
    `Confirmation du signalement #${reportId}`,
    ({ validation }) => validation.confirmReport(reportId)
  ), [runTransaction]);

  const manageValidator = useCallback((address, add) => {
    if (!isAddress(address) || address.toLowerCase() === "0x0000000000000000000000000000000000000000") {
      setTransaction({
        state: "error",
        label: add ? "Ajout du validateur" : "Retrait du validateur",
        message: "L’adresse Ethereum saisie est invalide.",
      });
      return Promise.resolve("");
    }
    const checksumAddress = getAddress(address);
    return runTransaction(
      add ? "Ajout du validateur" : "Retrait du validateur",
      ({ validation }) => add
        ? validation.addValidator(checksumAddress)
        : validation.removeValidator(checksumAddress)
    );
  }, [runTransaction]);

  const checkUrlHash = useCallback(async (hash) => {
    if (!provider) {
      throw new Error("La configuration frontend est incomplète.");
    }
    return findReportByHash(provider, APP_CONFIG, hash);
  }, [provider]);

  const loadHistory = useCallback(async (reportId) => {
    if (!provider || !snapshot) {
      throw new Error("Les données du contrat ne sont pas encore chargées.");
    }
    return loadReportHistory(provider, APP_CONFIG, reportId, snapshot.registryEvents);
  }, [provider, snapshot]);

  const reportById = useCallback((reportId) => (
    snapshot?.reports.find((report) => report.id === Number(reportId)) || null
  ), [snapshot]);

  const isAdmin = Boolean(snapshot?.isAdmin);
  const isValidator = Boolean(snapshot?.isValidator);
  const hasReported = Boolean(account && snapshot?.reports.some(
    (report) => report.reporter.toLowerCase() === account.toLowerCase()
  ));
  const role = deriveRole({ account, isAdmin, isValidator, hasReported });

  return {
    configErrors,
    snapshot,
    loading,
    refreshError,
    walletError,
    account,
    walletChainId,
    isWrongNetwork: Boolean(account && walletChainId !== SEPOLIA_CHAIN_ID),
    role,
    isAdmin,
    isValidator,
    transaction,
    clearTransaction: () => setTransaction(null),
    refresh,
    connectWallet,
    switchToSepolia,
    reportUrl,
    confirmReport,
    manageValidator,
    checkUrlHash,
    loadHistory,
    reportById,
  };
}

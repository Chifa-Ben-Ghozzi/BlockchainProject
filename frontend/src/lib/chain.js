import {
  BrowserProvider,
  Contract,
  JsonRpcProvider,
  getAddress,
  isAddress,
} from "ethers";
import registryAbi from "../generated/ThreatRegistry.abi.json";
import validationAbi from "../generated/ThreatValidation.abi.json";
import { getLogsInChunks, decodeLogs } from "./eventLogs";
import { SEPOLIA_CHAIN_ID } from "./config";

export const STATUS = Object.freeze({
  NONE: 0,
  REPORTED: 1,
  UNDER_REVIEW: 2,
  CONFIRMED_PHISHING: 3,
});

export const STATUS_LABELS = Object.freeze({
  [STATUS.NONE]: "Inconnu",
  [STATUS.REPORTED]: "Signalé",
  [STATUS.UNDER_REVIEW]: "En cours de validation",
  [STATUS.CONFIRMED_PHISHING]: "Phishing confirmé",
});

export function createReadProvider(rpcUrl) {
  return new JsonRpcProvider(rpcUrl);
}

export function createContracts(provider, config) {
  return {
    registry: new Contract(getAddress(config.registryAddress), registryAbi, provider),
    validation: new Contract(getAddress(config.validationAddress), validationAbi, provider),
  };
}

function tupleValue(tuple, name, index) {
  return tuple[name] ?? tuple[index];
}

function safeAddress(value) {
  return isAddress(value) ? getAddress(value) : value;
}

function asNumber(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new Error("Une valeur de contrat dépasse la limite numérique affichable.");
  }
  return number;
}

function keyForStatusEvent(args) {
  return [
    args.reportId.toString(),
    args.oldStatus.toString(),
    args.newStatus.toString(),
    String(args.changedBy).toLowerCase(),
    args.changedAt.toString(),
  ].join(":");
}

function statusEventIndex(events) {
  const index = new Map();
  for (const { parsed, log } of events) {
    if (parsed.name === "StatusChanged") {
      index.set(keyForStatusEvent(parsed.args), log.transactionHash);
    }
  }
  return index;
}

function applyValidatorEvents(events) {
  const validators = new Map();
  for (const { parsed } of events) {
    const address = safeAddress(parsed.args.validator);
    const key = address.toLowerCase();
    if (parsed.name === "ValidatorAdded") {
      validators.set(key, address);
    } else if (parsed.name === "ValidatorRemoved") {
      validators.delete(key);
    }
  }
  return [...validators.values()].sort((first, second) => first.localeCompare(second));
}

async function mapInBatches(items, batchSize, mapItem) {
  const results = [];
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const batch = items.slice(offset, offset + batchSize);
    results.push(...await Promise.all(batch.map(mapItem)));
  }
  return results;
}

export async function fetchSnapshot(provider, config, account = "") {
  const network = await provider.getNetwork();
  if (network.chainId !== BigInt(SEPOLIA_CHAIN_ID)) {
    throw new Error("L’URL RPC configurée n’est pas connectée au réseau Sepolia.");
  }

  const { registry, validation } = createContracts(provider, config);
  const latestBlock = await provider.getBlockNumber();
  const [total, thresholdValue, admin, registryLogs, validationLogs] = await Promise.all([
    registry.reportCount(),
    validation.confirmationThreshold(),
    validation.admin(),
    getLogsInChunks(
      provider,
      getAddress(config.registryAddress),
      config.deployBlock,
      latestBlock
    ),
    getLogsInChunks(
      provider,
      getAddress(config.validationAddress),
      config.deployBlock,
      latestBlock
    ),
  ]);
  const decodedRegistry = decodeLogs(registry.interface, registryLogs);
  const decodedValidation = decodeLogs(validation.interface, validationLogs);
  const threshold = asNumber(thresholdValue);
  const reportCount = asNumber(total);
  const reportTxById = new Map();
  const validatorsByReport = new Map();

  for (const { parsed, log } of decodedRegistry) {
    if (parsed.name === "ReportSubmitted") {
      reportTxById.set(parsed.args.reportId.toString(), log.transactionHash);
    }
  }
  for (const { parsed } of decodedValidation) {
    if (parsed.name === "ReportConfirmed") {
      const id = parsed.args.reportId.toString();
      const validators = validatorsByReport.get(id) || [];
      validators.push(safeAddress(parsed.args.validator));
      validatorsByReport.set(id, validators);
    }
  }

  const ids = Array.from({ length: reportCount }, (_, index) => index + 1);
  const reports = await mapInBatches(ids, 10, async (id) => {
    const [raw, confirmations, alreadyConfirmed] = await Promise.all([
      registry.getReport(id),
      validation.confirmationCount(id),
      account ? validation.hasConfirmed(id, account) : Promise.resolve(false),
    ]);
    return {
      id: asNumber(tupleValue(raw, "id", 0)),
      hash: String(tupleValue(raw, "urlHash", 1)),
      url: String(tupleValue(raw, "normalizedUrl", 2)),
      reporter: safeAddress(tupleValue(raw, "reporter", 3)),
      createdAt: asNumber(tupleValue(raw, "createdAt", 4)),
      status: asNumber(tupleValue(raw, "status", 5)),
      confirmations: asNumber(confirmations),
      threshold,
      alreadyConfirmed: Boolean(alreadyConfirmed),
      confirmingValidators: validatorsByReport.get(String(id)) || [],
      transactionHash: reportTxById.get(String(id)) || "",
    };
  });

  return {
    latestBlock,
    reportCount,
    threshold,
    admin: safeAddress(admin),
    validators: applyValidatorEvents(decodedValidation),
    reports,
    registryEvents: decodedRegistry,
    isAdmin: Boolean(account) && admin.toLowerCase() === account.toLowerCase(),
    isValidator: account ? Boolean(await validation.authorizedValidators(account)) : false,
  };
}

export async function findReportByHash(provider, config, hash) {
  const network = await provider.getNetwork();
  if (network.chainId !== BigInt(SEPOLIA_CHAIN_ID)) {
    throw new Error("L’URL RPC configurée n’est pas connectée au réseau Sepolia.");
  }
  const { registry, validation } = createContracts(provider, config);
  const reportId = asNumber(await registry.reportIdByUrlHash(hash));
  if (reportId === 0) {
    return null;
  }
  const [raw, confirmations, threshold] = await Promise.all([
    registry.getReport(reportId),
    validation.confirmationCount(reportId),
    validation.confirmationThreshold(),
  ]);
  return {
    id: asNumber(tupleValue(raw, "id", 0)),
    hash: String(tupleValue(raw, "urlHash", 1)),
    url: String(tupleValue(raw, "normalizedUrl", 2)),
    reporter: safeAddress(tupleValue(raw, "reporter", 3)),
    createdAt: asNumber(tupleValue(raw, "createdAt", 4)),
    status: asNumber(tupleValue(raw, "status", 5)),
    confirmations: asNumber(confirmations),
    threshold: asNumber(threshold),
  };
}

export async function getReportHistory(registry, reportId, registryEvents) {
  const history = await registry.getStatusHistory(reportId);
  const txIndex = statusEventIndex(registryEvents);
  return Array.from(history, (change) => {
    const oldStatus = asNumber(tupleValue(change, "oldStatus", 0));
    const newStatus = asNumber(tupleValue(change, "newStatus", 1));
    const changedBy = safeAddress(tupleValue(change, "changedBy", 2));
    const changedAt = asNumber(tupleValue(change, "changedAt", 3));
    const key = [
      String(reportId),
      String(oldStatus),
      String(newStatus),
      changedBy.toLowerCase(),
      String(changedAt),
    ].join(":");
    return {
      oldStatus,
      newStatus,
      changedBy,
      changedAt,
      transactionHash: txIndex.get(key) || "",
    };
  });
}

export async function loadReportHistory(provider, config, reportId, registryEvents) {
  const { registry } = createContracts(provider, config);
  return getReportHistory(registry, reportId, registryEvents);
}

export async function sendWithMetaMask(config, account, action) {
  if (!window.ethereum || window.ethereum.isMetaMask !== true) {
    throw new Error("MetaMask est nécessaire pour signer une transaction.");
  }
  const provider = new BrowserProvider(window.ethereum);
  const network = await provider.getNetwork();
  if (network.chainId !== BigInt(SEPOLIA_CHAIN_ID)) {
    throw new Error("MetaMask doit être connecté au réseau Sepolia.");
  }
  const signer = await provider.getSigner(account);
  const { validation, registry } = createContracts(signer, config);
  return action({ validation, registry, signer });
}

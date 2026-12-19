import { isAddress } from "ethers";

const env = import.meta.env;

export const APP_CONFIG = Object.freeze({
  registryAddress: env.VITE_THREAT_REGISTRY_ADDRESS || "",
  validationAddress: env.VITE_THREAT_VALIDATION_ADDRESS || "",
  rpcUrl: env.VITE_SEPOLIA_RPC_URL || "",
  deployBlock: env.VITE_DEPLOY_BLOCK ? Number(env.VITE_DEPLOY_BLOCK) : Number.NaN,
});

export function getConfigErrors(config = APP_CONFIG) {
  const errors = [];
  if (!isAddress(config.registryAddress)) {
    errors.push("VITE_THREAT_REGISTRY_ADDRESS");
  } else if (config.registryAddress.toLowerCase() === "0x0000000000000000000000000000000000000000") {
    errors.push("VITE_THREAT_REGISTRY_ADDRESS");
  }
  if (!isAddress(config.validationAddress)) {
    errors.push("VITE_THREAT_VALIDATION_ADDRESS");
  } else if (config.validationAddress.toLowerCase() === "0x0000000000000000000000000000000000000000") {
    errors.push("VITE_THREAT_VALIDATION_ADDRESS");
  }
  if (!config.rpcUrl || !/^https?:\/\//i.test(config.rpcUrl)
    || config.rpcUrl.includes("your-sepolia-rpc-provider")) {
    errors.push("VITE_SEPOLIA_RPC_URL");
  }
  if (!Number.isSafeInteger(config.deployBlock) || config.deployBlock < 0) {
    errors.push("VITE_DEPLOY_BLOCK");
  }
  return errors;
}

export const SEPOLIA_CHAIN_ID = 11155111;
export const SEPOLIA_CHAIN_ID_HEX = "0xaa36a7";

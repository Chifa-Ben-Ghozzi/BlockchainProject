const INITIAL_BLOCK_CHUNK = 2000;

export async function getLogsInChunks(
  provider,
  address,
  fromBlock,
  toBlock,
  initialChunk = INITIAL_BLOCK_CHUNK
) {
  if (fromBlock > toBlock) {
    return [];
  }

  const logs = [];
  let cursor = fromBlock;
  let chunkSize = initialChunk;

  while (cursor <= toBlock) {
    const endBlock = Math.min(cursor + chunkSize - 1, toBlock);
    try {
      const page = await provider.getLogs({
        address,
        fromBlock: cursor,
        toBlock: endBlock,
      });
      logs.push(...page);
      cursor = endBlock + 1;
    } catch (error) {
      if (chunkSize === 1) {
        throw new Error(
          "Le fournisseur RPC refuse encore cette plage de blocs pour eth_getLogs. "
          + "Vérifiez l’URL RPC ou utilisez un fournisseur Sepolia acceptant les requêtes d’événements.",
          { cause: error }
        );
      }
      chunkSize = Math.max(1, Math.floor(chunkSize / 2));
    }
  }

  return logs;
}

export function decodeLogs(contractInterface, logs) {
  const decoded = [];
  for (const log of logs) {
    try {
      const parsed = contractInterface.parseLog(log);
      if (parsed) {
        decoded.push({ parsed, log });
      }
    } catch {
      // Unknown events from the same contract are ignored.
    }
  }
  return decoded;
}

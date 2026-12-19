import { describe, expect, it, vi } from "vitest";
import { getLogsInChunks } from "./eventLogs";

describe("requêtes eth_getLogs par plages", () => {
  it("découpe une plage en blocs", async () => {
    const provider = {
      getLogs: vi.fn(async ({ fromBlock, toBlock }) => [{ fromBlock, toBlock }]),
    };

    const logs = await getLogsInChunks(provider, "0xabc", 10, 14, 2);

    expect(provider.getLogs).toHaveBeenCalledTimes(3);
    expect(logs).toEqual([
      { fromBlock: 10, toBlock: 11 },
      { fromBlock: 12, toBlock: 13 },
      { fromBlock: 14, toBlock: 14 },
    ]);
  });

  it("réduit la plage refusée puis affiche une erreur claire si un bloc échoue", async () => {
    const provider = {
      getLogs: vi.fn(async ({ fromBlock, toBlock }) => {
        if (toBlock - fromBlock + 1 > 1) {
          throw new Error("range too large");
        }
        if (fromBlock === 3) {
          throw new Error("provider unavailable");
        }
        return [];
      }),
    };

    await expect(getLogsInChunks(provider, "0xabc", 1, 3, 2))
      .rejects.toThrow("Le fournisseur RPC refuse encore cette plage");
  });
});

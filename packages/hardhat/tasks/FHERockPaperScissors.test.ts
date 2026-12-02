const actions: Record<string, (args: any, hre: any) => Promise<void>> = {};

jest.mock("hardhat/config", () => ({
  task: (name: string) => {
    const builder: any = {
      addParam: () => builder,
      setAction: (fn: any) => {
        actions[name] = fn;
        return builder;
      },
    };
    return builder;
  },
}));

jest.mock("ethers", () => ({
  isAddress: (a: string) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a),
}));

const ADDR = "0x" + "1".repeat(40);

beforeAll(() => {
  require("./FHERockPaperScissors");
});

let logSpy: jest.SpyInstance;
beforeEach(() => {
  logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  logSpy.mockRestore();
});

function logged(): string {
  return logSpy.mock.calls.map((c) => c.join(" ")).join("\n");
}

describe("task:game-info", () => {
  it("rejects invalid address", async () => {
    await expect(actions["task:game-info"]({ address: "bad" }, { ethers: {} })).rejects.toThrow("not an address");
  });

  it.each([
    [0n, "WaitingForPlayers"],
    [1n, "PlayerOnePlayed"],
    [2n, "PlayerTwoPlayed"],
    [3n, "WaitingForWinner"],
    [4n, "Resolved"],
  ])("prints state %s as %s", async (state, name) => {
    const ethers = {
      getContractAt: jest.fn().mockResolvedValue({ getGame: async () => [state, "p1", "p2", "g1", "g2", "w"] }),
    };
    await actions["task:game-info"]({ address: ADDR }, { ethers });
    expect(ethers.getContractAt).toHaveBeenCalledWith("FHERockPaperScissors", ADDR);
    expect(logged()).toContain(`state: ${name}`);
    expect(logged()).toContain("winnerAddress: w");
  });
});

describe("task:play", () => {
  function setup(opts: { logs?: any[]; state?: bigint } = {}) {
    const signer = { address: "0xsigner" };
    const play = jest.fn().mockResolvedValue({
      hash: "0xhash",
      wait: async () => ({ status: 1, logs: opts.logs ?? [] }),
    });
    const contract = {
      connect: jest.fn().mockReturnValue({ play }),
      getGame: async () => [opts.state ?? 1n],
    };
    const encrypt = jest.fn().mockResolvedValue({ handles: ["h"], inputProof: "proof" });
    const add8 = jest.fn().mockReturnValue({ encrypt });
    const hre = {
      ethers: { getSigners: async () => [signer], getContractAt: async () => contract },
      fhevm: { initializeCLIApi: jest.fn(), createEncryptedInput: jest.fn().mockReturnValue({ add8 }) },
    };
    return { hre, play, add8, signer, contract };
  }

  it("rejects invalid address", async () => {
    await expect(actions["task:play"]({ address: "x", gesture: "0", signerindex: "0" }, {})).rejects.toThrow(
      "not an address",
    );
  });

  it("rejects invalid gesture", async () => {
    await expect(actions["task:play"]({ address: ADDR, gesture: "a", signerindex: "0" }, {})).rejects.toThrow(
      "--gesture",
    );
  });

  it("rejects invalid signer index", async () => {
    await expect(actions["task:play"]({ address: ADDR, gesture: "1", signerindex: "-1" }, {})).rejects.toThrow(
      "--signerindex",
    );
    await expect(actions["task:play"]({ address: ADDR, gesture: "1", signerindex: "x" }, {})).rejects.toThrow(
      "--signerindex",
    );
  });

  it("plays and logs the event", async () => {
    const { hre, play, add8, signer, contract } = setup({
      logs: [{ fragment: { name: "Other" } }, { fragment: { name: "PlayerOnePlayed" }, args: ["0xabc", 7] }],
    });
    await actions["task:play"]({ address: ADDR, gesture: "2", signerindex: "0" }, hre);
    expect(add8).toHaveBeenCalledWith(2);
    expect(contract.connect).toHaveBeenCalledWith(signer);
    expect(play).toHaveBeenCalledWith("h", "proof");
    expect(logged()).toContain("Game played by 0xabc with gesture 7 succeeded!");
  });

  it("throws when event is missing", async () => {
    const { hre } = setup({ logs: [{}], state: 2n });
    await expect(actions["task:play"]({ address: ADDR, gesture: "0", signerindex: "0" }, hre)).rejects.toThrow(
      "PlayerTwoPlayed event not found",
    );
  });
});

describe("task:compute-winner", () => {
  function setup(logs: any[]) {
    const computeWinner = jest.fn().mockResolvedValue({ hash: "0xh", wait: async () => ({ status: 1, logs }) });
    const contract = {
      connect: jest.fn().mockReturnValue({ computeWinner }),
      getGame: async () => [3n],
    };
    return {
      computeWinner,
      hre: {
        ethers: { getSigners: async () => ["s0"], getContractAt: async () => contract },
        fhevm: { initializeCLIApi: jest.fn() },
      },
    };
  }

  it("rejects invalid address", async () => {
    const { hre } = setup([]);
    await expect(actions["task:compute-winner"]({ address: "nope" }, hre)).rejects.toThrow("not an address");
  });

  it("computes the winner", async () => {
    const { hre, computeWinner } = setup([{ fragment: { name: "WaitingForWinner" } }]);
    await actions["task:compute-winner"]({ address: ADDR }, hre);
    expect(computeWinner).toHaveBeenCalled();
    expect(logged()).toContain("[WaitingForWinner] Compute winner requested successfully");
  });

  it("throws when event is missing", async () => {
    const { hre } = setup([]);
    await expect(actions["task:compute-winner"]({ address: ADDR }, hre)).rejects.toThrow(
      "WaitingForWinner event not found",
    );
  });
});

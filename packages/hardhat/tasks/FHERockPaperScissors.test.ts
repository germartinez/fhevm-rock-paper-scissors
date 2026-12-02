/* eslint-disable @typescript-eslint/no-explicit-any */
const tasks: Record<string, any> = {};

jest.mock(
  "hardhat/config",
  () => ({
    task: (name: string) => {
      const def: any = { name };
      const builder: any = {
        addParam: () => builder,
        setAction: (fn: any) => {
          def.action = fn;
          tasks[name] = def;
          return builder;
        },
      };
      return builder;
    },
  }),
  { virtual: true },
);

jest.mock("ethers", () => ({ isAddress: (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a) }), { virtual: true });

import "./FHERockPaperScissors";

const ADDR = "0x" + "1".repeat(40);

function makeHre(opts: { state?: bigint; logName?: string | null } = {}) {
  const state = opts.state ?? 1n;
  const names = ["WaitingForPlayers", "PlayerOnePlayed", "PlayerTwoPlayed", "WaitingForWinner", "Resolved"];
  const logName = opts.logName === undefined ? names[Number(state)] ?? "Resolved" : opts.logName;
  const receipt = {
    status: 1,
    logs: logName ? [{ fragment: { name: logName }, args: ["0xplayer", 2n] }, { fragment: undefined, args: [] }] : [],
  };
  const tx = { hash: "0xhash", wait: jest.fn().mockResolvedValue(receipt) };
  const contract: any = {
    getGame: jest.fn().mockResolvedValue([state, "p1", "p2", "g1", "g2", "w"]),
    connect: jest.fn(),
    play: jest.fn().mockResolvedValue(tx),
    computeWinner: jest.fn().mockResolvedValue(tx),
  };
  contract.connect.mockReturnValue(contract);
  const signers = [{ address: "0xs0" }, { address: "0xs1" }];
  const encrypted = { handles: ["h"], inputProof: "proof" };
  const input = { add8: jest.fn().mockReturnThis(), encrypt: jest.fn().mockResolvedValue(encrypted) };
  const hre: any = {
    ethers: {
      getContractAt: jest.fn().mockResolvedValue(contract),
      getSigners: jest.fn().mockResolvedValue(signers),
    },
    fhevm: { initializeCLIApi: jest.fn().mockResolvedValue(undefined), createEncryptedInput: jest.fn().mockReturnValue(input) },
  };
  return { hre, contract, signers, input };
}

describe("FHERockPaperScissors tasks", () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => logSpy.mockRestore());

  it("registers all tasks", () => {
    expect(Object.keys(tasks).sort()).toEqual(["task:compute-winner", "task:game-info", "task:play"]);
  });

  describe("task:game-info", () => {
    it("rejects invalid address", async () => {
      const { hre } = makeHre();
      await expect(tasks["task:game-info"].action({ address: "nope" }, hre)).rejects.toThrow("not an address");
    });

    it.each([
      [0n, "WaitingForPlayers"],
      [1n, "PlayerOnePlayed"],
      [2n, "PlayerTwoPlayed"],
      [3n, "WaitingForWinner"],
      [4n, "Resolved"],
    ])("prints state %s as %s", async (state, name) => {
      const { hre, contract } = makeHre({ state });
      await tasks["task:game-info"].action({ address: ADDR }, hre);
      expect(hre.ethers.getContractAt).toHaveBeenCalledWith("FHERockPaperScissors", ADDR);
      expect(contract.getGame).toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith(`state: ${name}`);
      expect(logSpy).toHaveBeenCalledWith("winnerAddress: w");
    });
  });

  describe("task:play", () => {
    const args = { address: ADDR, gesture: "1", signerindex: "1" };

    it("rejects invalid address", async () => {
      const { hre } = makeHre();
      await expect(tasks["task:play"].action({ ...args, address: "x" }, hre)).rejects.toThrow("not an address");
    });

    it("rejects non-integer gesture", async () => {
      const { hre } = makeHre();
      await expect(tasks["task:play"].action({ ...args, gesture: "abc" }, hre)).rejects.toThrow("--gesture");
    });

    it("rejects invalid signer index", async () => {
      const { hre } = makeHre();
      await expect(tasks["task:play"].action({ ...args, signerindex: "x" }, hre)).rejects.toThrow("--signerindex");
      await expect(tasks["task:play"].action({ ...args, signerindex: "-1" }, hre)).rejects.toThrow("--signerindex");
    });

    it("plays and logs the event", async () => {
      const { hre, contract, signers, input } = makeHre({ state: 1n });
      await tasks["task:play"].action(args, hre);
      expect(hre.fhevm.createEncryptedInput).toHaveBeenCalledWith(ADDR, signers[1].address);
      expect(input.add8).toHaveBeenCalledWith(1);
      expect(contract.connect).toHaveBeenCalledWith(signers[1]);
      expect(contract.play).toHaveBeenCalledWith("h", "proof");
      expect(logSpy).toHaveBeenCalledWith("[PlayerOnePlayed] Game played by 0xplayer with gesture 2 succeeded!");
    });

    it("throws when the event is missing", async () => {
      const { hre } = makeHre({ state: 2n, logName: null });
      await expect(tasks["task:play"].action(args, hre)).rejects.toThrow("PlayerTwoPlayed event not found");
    });
  });

  describe("task:compute-winner", () => {
    it("rejects invalid address", async () => {
      const { hre } = makeHre();
      await expect(tasks["task:compute-winner"].action({ address: "bad" }, hre)).rejects.toThrow("not an address");
    });

    it("computes the winner", async () => {
      const { hre, contract, signers } = makeHre({ state: 3n, logName: "WaitingForWinner" });
      await tasks["task:compute-winner"].action({ address: ADDR }, hre);
      expect(contract.connect).toHaveBeenCalledWith(signers[0]);
      expect(contract.computeWinner).toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith("[WaitingForWinner] Compute winner requested successfully");
    });

    it("throws when event is missing", async () => {
      const { hre } = makeHre({ state: 3n, logName: null });
      await expect(tasks["task:compute-winner"].action({ address: ADDR }, hre)).rejects.toThrow(
        "WaitingForWinner event not found",
      );
    });
  });
});

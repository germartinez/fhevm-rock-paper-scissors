const actions: Record<string, (args: any, hre: any) => Promise<void>> = {};

jest.mock(
  "hardhat/config",
  () => ({
    task: (name: string) => {
      const builder: any = {
        addParam: () => builder,
        addOptionalParam: () => builder,
        setAction: (fn: any) => {
          actions[name] = fn;
          return builder;
        },
      };
      return builder;
    },
  }),
  { virtual: true },
);

import "./FHERockPaperScissorsFactory";

function makeHre(contract: any) {
  return {
    deployments: { get: jest.fn().mockResolvedValue({ address: "0xDeployed" }) },
    ethers: {
      getContractAt: jest.fn().mockResolvedValue(contract),
      getSigners: jest.fn().mockResolvedValue(["signer0"]),
    },
  };
}

describe("FHERockPaperScissorsFactory tasks", () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    logSpy.mockRestore();
  });

  it("prints the factory address", async () => {
    const hre = makeHre({});
    await actions["task:factory-address"]({}, hre);
    expect(logSpy).toHaveBeenCalledWith("FHERockPaperScissorsFactory address is 0xDeployed");
  });

  describe("task:create-game", () => {
    const makeContract = (logs: any[]) => {
      const tx = { hash: "0xhash", wait: jest.fn().mockResolvedValue({ status: 1, logs }) };
      const deployGame = jest.fn().mockResolvedValue(tx);
      return { contract: { connect: jest.fn().mockReturnValue({ deployGame }) }, deployGame };
    };

    it("creates a game and logs the event", async () => {
      const { contract, deployGame } = makeContract([
        { fragment: { name: "Other" }, args: [] },
        { fragment: { name: "GameCreated" }, args: ["0xGame", "0xCreator"] },
      ]);
      const hre = makeHre(contract);
      await actions["task:create-game"]({}, hre);
      expect(hre.deployments.get).toHaveBeenCalledWith("FHERockPaperScissorsFactory");
      expect(contract.connect).toHaveBeenCalledWith("signer0");
      expect(deployGame).toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith(
        "Deployment of new game (address=0xGame, creator=0xCreator) succeeded!",
      );
    });

    it("uses the provided address", async () => {
      const { contract } = makeContract([{ fragment: { name: "GameCreated" }, args: ["a", "b"] }]);
      const hre = makeHre(contract);
      await actions["task:create-game"]({ address: "0xCustom" }, hre);
      expect(hre.deployments.get).not.toHaveBeenCalled();
      expect(hre.ethers.getContractAt).toHaveBeenCalledWith("FHERockPaperScissorsFactory", "0xCustom");
    });

    it("throws when the event is missing", async () => {
      const { contract } = makeContract([{ fragment: undefined }]);
      await expect(actions["task:create-game"]({}, makeHre(contract))).rejects.toThrow(
        "GameCreated event not found",
      );
    });
  });

  describe("task:games", () => {
    it("lists games", async () => {
      const contract = { getPaginatedGames: jest.fn().mockResolvedValue(["0x1", "0x2"]) };
      const hre = makeHre(contract);
      await actions["task:games"]({ page: "1", pagesize: "10" }, hre);
      expect(contract.getPaginatedGames).toHaveBeenCalledWith(1, 10);
      expect(logSpy).toHaveBeenCalledWith("Games: [0x1, 0x2]");
    });

    it("uses the provided address", async () => {
      const contract = { getPaginatedGames: jest.fn().mockResolvedValue([]) };
      const hre = makeHre(contract);
      await actions["task:games"]({ page: "2", pagesize: "5", address: "0xCustom" }, hre);
      expect(hre.ethers.getContractAt).toHaveBeenCalledWith("FHERockPaperScissorsFactory", "0xCustom");
      expect(logSpy).toHaveBeenCalledWith("Games: []");
    });

    it("rejects a non-integer page", async () => {
      await expect(actions["task:games"]({ page: "x", pagesize: "10" }, makeHre({}))).rejects.toThrow(
        "--page",
      );
    });

    it("rejects a non-integer pagesize", async () => {
      await expect(actions["task:games"]({ page: "1", pagesize: "x" }, makeHre({}))).rejects.toThrow(
        "--pagesize",
      );
    });
  });

  describe("task:game-count", () => {
    it("prints the count", async () => {
      const contract = { gameCount: jest.fn().mockResolvedValue(7n) };
      await actions["task:game-count"]({}, makeHre(contract));
      expect(logSpy).toHaveBeenCalledWith("Game count: 7");
    });

    it("uses the provided address", async () => {
      const contract = { gameCount: jest.fn().mockResolvedValue(0) };
      const hre = makeHre(contract);
      await actions["task:game-count"]({ address: "0xCustom" }, hre);
      expect(hre.deployments.get).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith("Game count: 0");
    });
  });
});

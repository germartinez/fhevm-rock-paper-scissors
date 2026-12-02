import { FHEVMRockPaperScissors } from "../src/rock-paper-scissors";
import { Gesture } from "../src/types";

const mockCreateInstance = jest.fn();
const mockFactoryConnect = jest.fn();
const mockGameConnect = jest.fn();

jest.mock("@zama-fhe/relayer-sdk/node", () => ({
  createInstance: (...args: unknown[]) => mockCreateInstance(...args),
  SepoliaConfig: { chainId: 11155111 },
}));

jest.mock(
  "../src/types/factories/contracts/FHERockPaperScissorsFactory__factory",
  () => ({
    FHERockPaperScissorsFactory__factory: { connect: (...args: unknown[]) => mockFactoryConnect(...args) },
  }),
  { virtual: true },
);

jest.mock(
  "../src/types/factories/contracts/FHERockPaperScissors__factory",
  () => ({
    FHERockPaperScissors__factory: { connect: (...args: unknown[]) => mockGameConnect(...args) },
  }),
  { virtual: true },
);

const GAME = "0x1111111111111111111111111111111111111111";
const PLAYER = "0x2222222222222222222222222222222222222222";
const ZERO = "0x0000000000000000000000000000000000000000";
const ZERO_HASH = "0x" + "0".repeat(64);

function makeSigner(chainId: bigint | undefined = 11155111n, withProvider = true) {
  return {
    provider: withProvider
      ? { getNetwork: jest.fn().mockResolvedValue({ chainId }) }
      : undefined,
    getAddress: jest.fn().mockResolvedValue(PLAYER),
  } as any;
}

function makeFactory(topic = "0xtopic", parsed: any = { name: "GameCreated", args: [GAME] }) {
  return {
    getPaginatedGames: jest.fn().mockResolvedValue(["a", "b"]),
    deployGame: jest.fn(),
    interface: {
      getEvent: jest.fn().mockReturnValue({ topicHash: topic }),
      parseLog: jest.fn().mockReturnValue(parsed),
    },
  };
}

async function connected(factory = makeFactory()) {
  mockFactoryConnect.mockReturnValue(factory);
  const signer = makeSigner();
  const sdk = new FHEVMRockPaperScissors();
  await sdk.connect({ signer });
  return { sdk, signer, factory };
}

describe("FHEVMRockPaperScissors", () => {
  let encrypt: jest.Mock;
  let add8: jest.Mock;
  let createEncryptedInput: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    encrypt = jest.fn().mockResolvedValue({ handles: ["0xhandle"], inputProof: "0xproof" });
    add8 = jest.fn().mockReturnValue({ encrypt });
    createEncryptedInput = jest.fn().mockReturnValue({ add8 });
    mockCreateInstance.mockResolvedValue({ createEncryptedInput });
  });

  describe("connect", () => {
    it("throws if the signer has no provider", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: makeSigner(11155111n, false) })).rejects.toThrow(
        "Chain not provided in the signer",
      );
    });

    it("throws if the chain id is missing", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: makeSigner(0n) })).rejects.toThrow("Chain not provided in the signer");
    });

    it("throws if the chain is unsupported", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: makeSigner(1n) })).rejects.toThrow("Chain 1 not supported");
    });

    it("connects the factory and creates the FHEVM instance", async () => {
      await connected();
      expect(mockFactoryConnect).toHaveBeenCalledTimes(1);
      expect(mockCreateInstance).toHaveBeenCalledTimes(1);
    });
  });

  describe("getConnectedPlayerAddress", () => {
    it("throws if not connected", async () => {
      await expect(new FHEVMRockPaperScissors().getConnectedPlayerAddress()).rejects.toThrow("Signer not connected");
    });

    it("returns the signer address", async () => {
      const { sdk } = await connected();
      await expect(sdk.getConnectedPlayerAddress()).resolves.toBe(PLAYER);
    });
  });

  describe("getGames", () => {
    it("throws if the factory is not initialized", async () => {
      await expect(new FHEVMRockPaperScissors().getGames({})).rejects.toThrow("Factory contract not initialized");
    });

    it("uses defaults when no params are given", async () => {
      const { sdk, factory } = await connected();
      await expect(sdk.getGames({})).resolves.toEqual(["a", "b"]);
      expect(factory.getPaginatedGames).toHaveBeenCalledWith(1, 10);
    });

    it("normalizes invalid page and oversized pageSize", async () => {
      const { sdk, factory } = await connected();
      await sdk.getGames({ page: -2, pageSize: 50 });
      expect(factory.getPaginatedGames).toHaveBeenLastCalledWith(1, 10);
    });

    it("keeps valid page and pageSize", async () => {
      const { sdk, factory } = await connected();
      await sdk.getGames({ page: 3, pageSize: 5 });
      expect(factory.getPaginatedGames).toHaveBeenLastCalledWith(3, 5);
    });
  });

  describe("getGameInfo", () => {
    it("throws if no signer is connected", async () => {
      await expect(new FHEVMRockPaperScissors().getGameInfo({ gameAddress: GAME })).rejects.toThrow(
        "Signer not connected",
      );
    });

    it("returns structured game info", async () => {
      const { sdk } = await connected();
      mockGameConnect.mockReturnValue({
        getGame: jest.fn().mockResolvedValue([1n, PLAYER, ZERO, "0xabc", ZERO_HASH, ZERO]),
      });
      const info = await sdk.getGameInfo({ gameAddress: GAME });
      expect(info.state).toBe("PlayerOnePlayed");
      expect(info.player1).toBe(PLAYER);
      expect(info.player2).toBeUndefined();
      expect(info.gesture1).toBe("0xabc");
      expect(info.gesture2).toBeUndefined();
      expect(info.winnerAddress).toBeUndefined();
    });
  });

  describe("createGame", () => {
    it("throws if the factory is not initialized", async () => {
      await expect(new FHEVMRockPaperScissors().createGame()).rejects.toThrow("Factory contract not initialized");
    });

    it("returns the game address from the GameCreated log", async () => {
      const factory = makeFactory();
      const { sdk } = await connected(factory);
      const receipt = { status: 1, logs: [{ topics: ["0xother"] }, { topics: ["0xtopic"] }] };
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue(receipt) });
      const { wait } = await sdk.createGame();
      await expect(wait()).resolves.toEqual({ receipt, gameAddress: GAME });
    });

    it("fails if no matching log is found", async () => {
      const factory = makeFactory();
      const { sdk } = await connected(factory);
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xother"] }] }) });
      const { wait } = await sdk.createGame();
      await expect(wait()).rejects.toThrow("Game creation failed");
    });

    it("fails if the parsed log has a different name", async () => {
      const factory = makeFactory("0xtopic", { name: "Other", args: [] });
      const { sdk } = await connected(factory);
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xtopic"] }] }) });
      const { wait } = await sdk.createGame();
      await expect(wait()).rejects.toThrow("Game creation failed");
    });

    it("fails if the receipt is null", async () => {
      const factory = makeFactory();
      const { sdk } = await connected(factory);
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue(null) });
      const { wait } = await sdk.createGame();
      await expect(wait()).rejects.toThrow("Game creation failed");
    });
  });

  describe("play", () => {
    function makeGame(state: bigint, receipt: any = null, parsed: any = { name: "PlayerOnePlayed", args: [PLAYER] }) {
      const tx = { wait: jest.fn().mockResolvedValue(receipt) };
      const game = {
        getGame: jest.fn().mockResolvedValue([state]),
        play: jest.fn().mockResolvedValue(tx),
        interface: {
          getEvent: jest.fn((name: string) => ({ topicHash: name === "PlayerOnePlayed" ? "0xone" : "0xtwo" })),
          parseLog: jest.fn().mockReturnValue(parsed),
        },
      };
      mockGameConnect.mockReturnValue(game);
      return { game, tx };
    }

    it("throws if no signer is connected", async () => {
      await expect(new FHEVMRockPaperScissors().play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow(
        "Signer not connected",
      );
    });

    it("throws if the game is in a wrong state", async () => {
      const { sdk } = await connected();
      makeGame(2n);
      await expect(sdk.play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow(/Game state: PlayerTwoPlayed/);
    });

    it("encrypts and submits the gesture, then resolves the player address", async () => {
      const { sdk } = await connected();
      const receipt = { logs: [{ topics: ["0xnone"] }, { topics: ["0xone"] }] };
      const { game } = makeGame(0n, receipt);
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Paper });
      expect(createEncryptedInput).toHaveBeenCalledWith(GAME, PLAYER);
      expect(add8).toHaveBeenCalledWith(Gesture.Paper);
      expect(game.play).toHaveBeenCalledWith("0xhandle", "0xproof");
      await expect(wait()).resolves.toEqual({ receipt, playerAddress: PLAYER });
    });

    it("recognizes the PlayerTwoPlayed event", async () => {
      const { sdk } = await connected();
      const receipt = { logs: [{ topics: ["0xtwo"] }] };
      makeGame(1n, receipt, { name: "PlayerTwoPlayed", args: [PLAYER] });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Scissors });
      await expect(wait()).resolves.toEqual({ receipt, playerAddress: PLAYER });
    });

    it("fails if no play event is found", async () => {
      const { sdk } = await connected();
      makeGame(0n, { logs: [{ topics: ["0xnone"] }] });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      await expect(wait()).rejects.toThrow("Play failed");
    });

    it("fails if the parsed log name does not match", async () => {
      const { sdk } = await connected();
      makeGame(0n, { logs: [{ topics: ["0xone"] }] }, { name: "Other", args: [] });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      await expect(wait()).rejects.toThrow("Play failed");
    });

    it("fails if the receipt is null", async () => {
      const { sdk } = await connected();
      makeGame(0n, null);
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      await expect(wait()).rejects.toThrow("Play failed");
    });
  });

  describe("computeWinner", () => {
    function makeGame(state: bigint, receipt: any) {
      const game = {
        getGame: jest.fn().mockResolvedValue([state]),
        computeWinner: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue(receipt) }),
      };
      mockGameConnect.mockReturnValue(game);
      return game;
    }

    it("throws if no signer is connected", async () => {
      await expect(new FHEVMRockPaperScissors().computeWinner(GAME)).rejects.toThrow("Signer not connected");
    });

    it("throws if the game is in a wrong state", async () => {
      const { sdk } = await connected();
      makeGame(0n, null);
      await expect(sdk.computeWinner(GAME)).rejects.toThrow(/Game state: WaitingForPlayers/);
    });

    it("returns the receipt on success", async () => {
      const { sdk } = await connected();
      const receipt = { status: 1 };
      const game = makeGame(2n, receipt);
      const { wait } = await sdk.computeWinner(GAME);
      expect(game.computeWinner).toHaveBeenCalled();
      await expect(wait()).resolves.toEqual({ receipt });
    });

    it("fails if the receipt status is not 1", async () => {
      const { sdk } = await connected();
      makeGame(2n, { status: 0 });
      const { wait } = await sdk.computeWinner(GAME);
      await expect(wait()).rejects.toThrow("Winner computation failed");
    });
  });
});

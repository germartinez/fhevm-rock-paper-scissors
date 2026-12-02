import { createInstance } from "@zama-fhe/relayer-sdk/node";
import { FHERockPaperScissors__factory } from "./types/factories/contracts/FHERockPaperScissors__factory";
import { FHERockPaperScissorsFactory__factory } from "./types/factories/contracts/FHERockPaperScissorsFactory__factory";
import { FHEVMRockPaperScissors } from "./rock-paper-scissors";
import { Gesture } from "./types";

jest.mock("@zama-fhe/relayer-sdk/node", () => ({
  createInstance: jest.fn(),
  SepoliaConfig: {},
}));
jest.mock(
  "./types/factories/contracts/FHERockPaperScissors__factory",
  () => ({ FHERockPaperScissors__factory: { connect: jest.fn() } }),
  { virtual: true },
);
jest.mock(
  "./types/factories/contracts/FHERockPaperScissorsFactory__factory",
  () => ({ FHERockPaperScissorsFactory__factory: { connect: jest.fn() } }),
  { virtual: true },
);

const PLAYER = "0x1111111111111111111111111111111111111111";
const GAME = "0x2222222222222222222222222222222222222222";
const ZERO = "0x0000000000000000000000000000000000000000";
const ZERO_HASH = "0x" + "0".repeat(64);

const mockCreateInstance = createInstance as jest.Mock;
const mockGameConnect = FHERockPaperScissors__factory.connect as unknown as jest.Mock;
const mockFactoryConnect = FHERockPaperScissorsFactory__factory.connect as unknown as jest.Mock;

function makeSigner(chainId: bigint | undefined = 11155111n) {
  return {
    provider: { getNetwork: jest.fn().mockResolvedValue({ chainId }) },
    getAddress: jest.fn().mockResolvedValue(PLAYER),
  } as any;
}

function makeFactory() {
  return {
    getPaginatedGames: jest.fn().mockResolvedValue([GAME]),
    deployGame: jest.fn(),
    interface: {
      getEvent: jest.fn().mockReturnValue({ topicHash: "0xcreated" }),
      parseLog: jest.fn(),
    },
  };
}

function makeGame(state: number) {
  return {
    getGame: jest.fn().mockResolvedValue([BigInt(state), PLAYER, ZERO, ZERO_HASH, ZERO_HASH, ZERO]),
    play: jest.fn(),
    computeWinner: jest.fn(),
    interface: {
      getEvent: jest.fn((name: string) => ({ topicHash: `0x${name}` })),
      parseLog: jest.fn(),
    },
  };
}

describe("FHEVMRockPaperScissors", () => {
  let factory: ReturnType<typeof makeFactory>;
  let fheInstance: any;

  beforeEach(() => {
    jest.clearAllMocks();
    factory = makeFactory();
    mockFactoryConnect.mockReturnValue(factory);
    fheInstance = {
      createEncryptedInput: jest.fn().mockReturnValue({
        add8: jest.fn().mockReturnValue({
          encrypt: jest.fn().mockResolvedValue({ handles: ["0xhandle"], inputProof: "0xproof" }),
        }),
      }),
    };
    mockCreateInstance.mockResolvedValue(fheInstance);
  });

  async function connected() {
    const sdk = new FHEVMRockPaperScissors();
    const signer = makeSigner();
    await sdk.connect({ signer });
    return { sdk, signer };
  }

  describe("connect", () => {
    it("connects to a supported chain", async () => {
      const { sdk } = await connected();
      expect(mockFactoryConnect).toHaveBeenCalledTimes(1);
      expect(mockCreateInstance).toHaveBeenCalledTimes(1);
      await expect(sdk.getConnectedPlayerAddress()).resolves.toBe(PLAYER);
    });

    it("throws when the signer has no provider", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: {} as any })).rejects.toThrow("Chain not provided in the signer");
    });

    it("throws on an unsupported chain", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: makeSigner(1n) })).rejects.toThrow("Chain 1 not supported");
    });
  });

  describe("not connected", () => {
    it("rejects every operation", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.getConnectedPlayerAddress()).rejects.toThrow("Signer not connected");
      await expect(sdk.getGames({})).rejects.toThrow("Factory contract not initialized");
      await expect(sdk.getGameInfo({ gameAddress: GAME })).rejects.toThrow("Signer not connected");
      await expect(sdk.createGame()).rejects.toThrow("Factory contract not initialized");
      await expect(sdk.play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow("Signer not connected");
      await expect(sdk.computeWinner(GAME)).rejects.toThrow("Signer not connected");
    });

    it("requires the factory and FHEVM instance for play and computeWinner", async () => {
      const sdk = new FHEVMRockPaperScissors();
      (sdk as any).constructor; // no-op to keep the instance referenced
      // Connect with a signer, then break the factory/instance by failing createInstance
      mockCreateInstance.mockRejectedValueOnce(new Error("boom"));
      await expect(sdk.connect({ signer: makeSigner() })).rejects.toThrow("boom");
      await expect(sdk.play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow(
        "FHEVM instance not initialized",
      );
      await expect(sdk.computeWinner(GAME)).rejects.toThrow("FHEVM instance not initialized");
    });
  });

  describe("getGames", () => {
    it("uses defaults when no params are given", async () => {
      const { sdk } = await connected();
      await expect(sdk.getGames({})).resolves.toEqual([GAME]);
      expect(factory.getPaginatedGames).toHaveBeenCalledWith(1, 10);
    });

    it("normalizes invalid values", async () => {
      const { sdk } = await connected();
      await sdk.getGames({ page: -3, pageSize: 50 });
      expect(factory.getPaginatedGames).toHaveBeenCalledWith(1, 10);
    });

    it("passes valid values through", async () => {
      const { sdk } = await connected();
      await sdk.getGames({ page: 3, pageSize: 5 });
      expect(factory.getPaginatedGames).toHaveBeenCalledWith(3, 5);
    });
  });

  describe("getGameInfo", () => {
    it("returns structured info", async () => {
      const { sdk } = await connected();
      mockGameConnect.mockReturnValue(makeGame(1));
      const info = await sdk.getGameInfo({ gameAddress: GAME });
      expect(info.state).toBe("PlayerOnePlayed");
      expect(info.player1).toBe(PLAYER);
      expect(info.player2).toBeUndefined();
      expect(info.gesture1).toBeUndefined();
      expect(info.winnerAddress).toBeUndefined();
    });
  });

  describe("createGame", () => {
    it("returns the game address from the GameCreated log", async () => {
      const { sdk } = await connected();
      const receipt = { status: 1, logs: [{ topics: ["0xother"] }, { topics: ["0xcreated"] }] };
      factory.deployGame.mockResolvedValue({ hash: "0xtx", wait: jest.fn().mockResolvedValue(receipt) });
      factory.interface.parseLog.mockReturnValue({ name: "GameCreated", args: [GAME] });
      const { tx, wait } = await sdk.createGame();
      expect(tx.hash).toBe("0xtx");
      await expect(wait()).resolves.toEqual({ receipt, gameAddress: GAME });
    });

    it("throws when no matching log exists", async () => {
      const { sdk } = await connected();
      factory.deployGame.mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xother"] }] }),
      });
      const { wait } = await sdk.createGame();
      await expect(wait()).rejects.toThrow("Game creation failed");
    });

    it("throws when the parsed log has another name or receipt is null", async () => {
      const { sdk } = await connected();
      factory.deployGame.mockResolvedValueOnce({
        wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xcreated"] }] }),
      });
      factory.interface.parseLog.mockReturnValue({ name: "Other", args: [] });
      await expect((await sdk.createGame()).wait()).rejects.toThrow("Game creation failed");
      factory.deployGame.mockResolvedValueOnce({ wait: jest.fn().mockResolvedValue(null) });
      await expect((await sdk.createGame()).wait()).rejects.toThrow("Game creation failed");
    });
  });

  describe("play", () => {
    it("encrypts the gesture and returns the player address", async () => {
      const { sdk } = await connected();
      const game = makeGame(0);
      mockGameConnect.mockReturnValue(game);
      const receipt = { logs: [{ topics: ["0xother"] }, { topics: ["0xPlayerTwoPlayed"] }] };
      game.play.mockResolvedValue({ wait: jest.fn().mockResolvedValue(receipt) });
      game.interface.parseLog.mockReturnValue({ name: "PlayerTwoPlayed", args: [PLAYER] });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Paper });
      expect(fheInstance.createEncryptedInput).toHaveBeenCalledWith(GAME, PLAYER);
      expect(game.play).toHaveBeenCalledWith("0xhandle", "0xproof");
      await expect(wait()).resolves.toEqual({ receipt, playerAddress: PLAYER });
    });

    it("accepts the PlayerOnePlayed event", async () => {
      const { sdk } = await connected();
      const game = makeGame(1);
      mockGameConnect.mockReturnValue(game);
      game.play.mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xPlayerOnePlayed"] }] }),
      });
      game.interface.parseLog.mockReturnValue({ name: "PlayerOnePlayed", args: [PLAYER] });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      expect((await wait()).playerAddress).toBe(PLAYER);
    });

    it("throws when the game is in the wrong state", async () => {
      const { sdk } = await connected();
      mockGameConnect.mockReturnValue(makeGame(4));
      await expect(sdk.play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow(/Game state: Resolved/);
    });

    it("throws when no play event is found", async () => {
      const { sdk } = await connected();
      const game = makeGame(0);
      mockGameConnect.mockReturnValue(game);
      game.play.mockResolvedValue({ wait: jest.fn().mockResolvedValue({ logs: [] }) });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      await expect(wait()).rejects.toThrow("Play failed");
    });

    it("throws when the parsed event name is unexpected", async () => {
      const { sdk } = await connected();
      const game = makeGame(0);
      mockGameConnect.mockReturnValue(game);
      game.play.mockResolvedValue({
        wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xPlayerOnePlayed"] }] }),
      });
      game.interface.parseLog.mockReturnValue({ name: "Resolved", args: [] });
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      await expect(wait()).rejects.toThrow("Play failed");
    });
  });

  describe("computeWinner", () => {
    it("returns the receipt on success", async () => {
      const { sdk } = await connected();
      const game = makeGame(2);
      mockGameConnect.mockReturnValue(game);
      const receipt = { status: 1 };
      game.computeWinner.mockResolvedValue({ wait: jest.fn().mockResolvedValue(receipt) });
      const { wait } = await sdk.computeWinner(GAME);
      await expect(wait()).resolves.toEqual({ receipt });
    });

    it("throws when the transaction status is not 1", async () => {
      const { sdk } = await connected();
      const game = makeGame(2);
      mockGameConnect.mockReturnValue(game);
      game.computeWinner.mockResolvedValue({ wait: jest.fn().mockResolvedValue({ status: 0 }) });
      const { wait } = await sdk.computeWinner(GAME);
      await expect(wait()).rejects.toThrow("Winner computation failed");
    });

    it("throws when the game is in the wrong state", async () => {
      const { sdk } = await connected();
      mockGameConnect.mockReturnValue(makeGame(0));
      await expect(sdk.computeWinner(GAME)).rejects.toThrow(/Game state: WaitingForPlayers/);
    });
  });
});

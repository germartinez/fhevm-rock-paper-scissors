const mockCreateInstance = jest.fn();
const mockFactoryConnect = jest.fn();
const mockGameConnect = jest.fn();
const mockValidateGameState = jest.fn();
const mockGetGameInfo = jest.fn();

jest.mock("@zama-fhe/relayer-sdk/node", () => ({
  createInstance: (...args: unknown[]) => mockCreateInstance(...args),
  SepoliaConfig: { chainId: 11155111 },
}));
jest.mock(
  "../src/types/factories/contracts/FHERockPaperScissorsFactory__factory",
  () => ({ FHERockPaperScissorsFactory__factory: { connect: (...a: unknown[]) => mockFactoryConnect(...a) } }),
  { virtual: true },
);
jest.mock(
  "../src/types/factories/contracts/FHERockPaperScissors__factory",
  () => ({ FHERockPaperScissors__factory: { connect: (...a: unknown[]) => mockGameConnect(...a) } }),
  { virtual: true },
);
jest.mock("../src/types/contracts/FHERockPaperScissorsFactory", () => ({}), { virtual: true });
jest.mock("../src/utils", () => ({
  getGameInfo: (...a: unknown[]) => mockGetGameInfo(...a),
  validateGameState: (...a: unknown[]) => mockValidateGameState(...a),
}));

import { FHEVMRockPaperScissors } from "../src/rock-paper-scissors";
import { Gesture } from "../src/types";

const GAME = "0x00000000000000000000000000000000000000aa";
const PLAYER = "0x00000000000000000000000000000000000000bb";

function makeSigner(chainId: bigint | undefined = 11155111n, withProvider = true) {
  return {
    provider: withProvider ? { getNetwork: jest.fn().mockResolvedValue({ chainId }) } : undefined,
    getAddress: jest.fn().mockResolvedValue(PLAYER),
  } as any;
}

describe("FHEVMRockPaperScissors", () => {
  let factory: any;
  let sdkInstance: any;
  let encrypt: jest.Mock;
  let add8: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    factory = {
      getPaginatedGames: jest.fn().mockResolvedValue(["0x1"]),
      deployGame: jest.fn(),
      interface: { getEvent: jest.fn(), parseLog: jest.fn() },
    };
    mockFactoryConnect.mockReturnValue(factory);
    encrypt = jest.fn().mockResolvedValue({ handles: ["0xhandle"], inputProof: "0xproof" });
    add8 = jest.fn().mockReturnValue({ encrypt });
    sdkInstance = { createEncryptedInput: jest.fn().mockReturnValue({ add8 }) };
    mockCreateInstance.mockResolvedValue(sdkInstance);
    mockValidateGameState.mockResolvedValue(undefined);
  });

  async function connected() {
    const sdk = new FHEVMRockPaperScissors();
    const signer = makeSigner();
    await sdk.connect({ signer });
    return { sdk, signer };
  }

  describe("connect", () => {
    it("connects to a supported chain", async () => {
      const { signer } = await connected();
      expect(mockFactoryConnect).toHaveBeenCalledWith("0x87B44cB816dbfd73645c8CE6F2d0807cCBc77E91", signer);
      expect(mockCreateInstance).toHaveBeenCalledTimes(1);
    });

    it("throws without a provider", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: makeSigner(1n, false) })).rejects.toThrow("Chain not provided in the signer");
    });

    it("throws on an unsupported chain", async () => {
      const sdk = new FHEVMRockPaperScissors();
      await expect(sdk.connect({ signer: makeSigner(1n) })).rejects.toThrow("Chain 1 not supported");
    });
  });

  describe("getConnectedPlayerAddress", () => {
    it("throws when not connected", async () => {
      await expect(new FHEVMRockPaperScissors().getConnectedPlayerAddress()).rejects.toThrow("Signer not connected");
    });

    it("returns the signer address", async () => {
      const { sdk } = await connected();
      await expect(sdk.getConnectedPlayerAddress()).resolves.toBe(PLAYER);
    });
  });

  describe("getGames", () => {
    it("throws when the factory is not initialized", async () => {
      await expect(new FHEVMRockPaperScissors().getGames({})).rejects.toThrow("Factory contract not initialized");
    });

    it("uses defaults for missing or invalid values", async () => {
      const { sdk } = await connected();
      await expect(sdk.getGames({})).resolves.toEqual(["0x1"]);
      expect(factory.getPaginatedGames).toHaveBeenLastCalledWith(1, 10);
      await sdk.getGames({ page: -2, pageSize: 50 });
      expect(factory.getPaginatedGames).toHaveBeenLastCalledWith(1, 10);
    });

    it("passes valid values through", async () => {
      const { sdk } = await connected();
      await sdk.getGames({ page: 3, pageSize: 5 });
      expect(factory.getPaginatedGames).toHaveBeenLastCalledWith(3, 5);
    });
  });

  describe("getGameInfo", () => {
    it("throws when not connected", async () => {
      await expect(new FHEVMRockPaperScissors().getGameInfo({ gameAddress: GAME })).rejects.toThrow(
        "Signer not connected",
      );
    });

    it("returns the formatted game info", async () => {
      const { sdk, signer } = await connected();
      mockGameConnect.mockReturnValue({ getGame: jest.fn().mockResolvedValue([1, "p1", "p2", "g1", "g2", "w"]) });
      mockGetGameInfo.mockReturnValue({ state: "PlayerOnePlayed" });
      await expect(sdk.getGameInfo({ gameAddress: GAME })).resolves.toEqual({ state: "PlayerOnePlayed" });
      expect(mockGameConnect).toHaveBeenCalledWith(GAME, signer);
      expect(mockGetGameInfo).toHaveBeenCalledWith(1, "p1", "p2", "g1", "g2", "w");
    });
  });

  describe("createGame", () => {
    it("throws when the factory is not initialized", async () => {
      await expect(new FHEVMRockPaperScissors().createGame()).rejects.toThrow("Factory contract not initialized");
    });

    it("returns the game address from the event", async () => {
      const { sdk } = await connected();
      const receipt = { logs: [{ topics: ["0xother"] }, { topics: ["0xtopic"] }] };
      factory.deployGame.mockResolvedValue({ hash: "0xtx", wait: jest.fn().mockResolvedValue(receipt) });
      factory.interface.getEvent.mockReturnValue({ topicHash: "0xtopic" });
      factory.interface.parseLog.mockReturnValue({ name: "GameCreated", args: [GAME] });
      const { tx, wait } = await sdk.createGame();
      expect(tx.hash).toBe("0xtx");
      await expect(wait()).resolves.toEqual({ receipt, gameAddress: GAME });
    });

    it("fails when no matching event is found", async () => {
      const { sdk } = await connected();
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xother"] }] }) });
      factory.interface.getEvent.mockReturnValue({ topicHash: "0xtopic" });
      const { wait } = await sdk.createGame();
      await expect(wait()).rejects.toThrow("Game creation failed");
    });

    it("fails when the event parses to another name or the receipt is null", async () => {
      const { sdk } = await connected();
      factory.interface.getEvent.mockReturnValue({ topicHash: "0xtopic" });
      factory.interface.parseLog.mockReturnValue({ name: "Other", args: [] });
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xtopic"] }] }) });
      await expect((await sdk.createGame()).wait()).rejects.toThrow("Game creation failed");
      factory.deployGame.mockResolvedValue({ wait: jest.fn().mockResolvedValue(null) });
      await expect((await sdk.createGame()).wait()).rejects.toThrow("Game creation failed");
    });
  });

  describe("play", () => {
    it("throws when not connected", async () => {
      await expect(new FHEVMRockPaperScissors().play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow(
        "Signer not connected",
      );
    });

    it("encrypts the gesture and submits it", async () => {
      const { sdk } = await connected();
      const game = {
        play: jest.fn(),
        interface: { getEvent: jest.fn((n: string) => ({ topicHash: `0x${n}` })), parseLog: jest.fn() },
      };
      const receipt = { logs: [{ topics: ["0xnone"] }, { topics: ["0xPlayerTwoPlayed"] }] };
      game.play.mockResolvedValue({ hash: "0xtx", wait: jest.fn().mockResolvedValue(receipt) });
      game.interface.parseLog.mockReturnValue({ name: "PlayerTwoPlayed", args: [PLAYER] });
      mockGameConnect.mockReturnValue(game);

      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Paper });
      expect(mockValidateGameState).toHaveBeenCalledWith(game, [0, 1]);
      expect(sdkInstance.createEncryptedInput).toHaveBeenCalledWith(GAME, PLAYER);
      expect(add8).toHaveBeenCalledWith(Gesture.Paper);
      expect(game.play).toHaveBeenCalledWith("0xhandle", "0xproof");
      await expect(wait()).resolves.toEqual({ receipt, playerAddress: PLAYER });
    });

    it("propagates state validation errors", async () => {
      const { sdk } = await connected();
      mockGameConnect.mockReturnValue({});
      mockValidateGameState.mockRejectedValue(new Error("bad state"));
      await expect(sdk.play({ gameAddress: GAME, gesture: Gesture.Rock })).rejects.toThrow("bad state");
    });

    it("fails when no play event is found", async () => {
      const { sdk } = await connected();
      const game = {
        play: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({ logs: [{ topics: ["0xPlayerOnePlayed"] }] }) }),
        interface: { getEvent: jest.fn((n: string) => ({ topicHash: `0x${n}` })), parseLog: jest.fn().mockReturnValue({ name: "Nope" }) },
      };
      mockGameConnect.mockReturnValue(game);
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Scissors });
      await expect(wait()).rejects.toThrow("Play failed");
    });

    it("fails with a null receipt", async () => {
      const { sdk } = await connected();
      const game = {
        play: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue(null) }),
        interface: { getEvent: jest.fn((n: string) => ({ topicHash: `0x${n}` })) },
      };
      mockGameConnect.mockReturnValue(game);
      const { wait } = await sdk.play({ gameAddress: GAME, gesture: Gesture.Rock });
      await expect(wait()).rejects.toThrow("Play failed");
    });
  });

  describe("computeWinner", () => {
    it("throws when not connected", async () => {
      await expect(new FHEVMRockPaperScissors().computeWinner(GAME)).rejects.toThrow("Signer not connected");
    });

    it("returns the receipt on success", async () => {
      const { sdk } = await connected();
      const receipt = { status: 1 };
      const game = { computeWinner: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue(receipt) }) };
      mockGameConnect.mockReturnValue(game);
      const { wait } = await sdk.computeWinner(GAME);
      expect(mockValidateGameState).toHaveBeenCalledWith(game, [2]);
      await expect(wait()).resolves.toEqual({ receipt });
    });

    it("fails when the receipt status is not 1", async () => {
      const { sdk } = await connected();
      const game = { computeWinner: jest.fn().mockResolvedValue({ wait: jest.fn().mockResolvedValue({ status: 0 }) }) };
      mockGameConnect.mockReturnValue(game);
      const { wait } = await sdk.computeWinner(GAME);
      await expect(wait()).rejects.toThrow("Winner computation failed");
    });
  });
});

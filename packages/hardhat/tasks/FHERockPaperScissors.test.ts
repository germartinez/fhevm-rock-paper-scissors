import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const actions = vi.hoisted(() => ({} as Record<string, (args: any, hre: any) => Promise<void>>));

vi.mock('hardhat/config', () => ({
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

const ADDR = '0x' + '1'.repeat(40);

function makeHre(opts: { state?: bigint; logName?: string | null } = {}) {
  const state = opts.state ?? 0n;
  const logName = opts.logName === undefined ? 'WaitingForPlayers' : opts.logName;
  const receipt = {
    status: 1,
    logs: logName ? [{ fragment: { name: logName }, args: ['0xplayer', 7] }, {}] : [{ fragment: undefined }],
  };
  const tx = { hash: '0xhash', wait: vi.fn().mockResolvedValue(receipt) };
  const contract: any = {
    getGame: vi.fn().mockResolvedValue([state, 'p1', 'p2', 'g1', 'g2', 'w']),
    connect: vi.fn(() => contract),
    play: vi.fn().mockResolvedValue(tx),
    computeWinner: vi.fn().mockResolvedValue(tx),
  };
  const encrypted = { handles: ['h0'], inputProof: 'proof' };
  const input = { add8: vi.fn(() => ({ encrypt: vi.fn().mockResolvedValue(encrypted) })) };
  const hre = {
    ethers: {
      getContractAt: vi.fn().mockResolvedValue(contract),
      getSigners: vi.fn().mockResolvedValue([{ address: '0xs0' }, { address: '0xs1' }]),
    },
    fhevm: {
      initializeCLIApi: vi.fn().mockResolvedValue(undefined),
      createEncryptedInput: vi.fn(() => input),
    },
  };
  return { hre, contract, input };
}

describe('FHERockPaperScissors tasks', () => {
  beforeAll(async () => {
    await import('./FHERockPaperScissors');
  });

  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    log = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  describe('task:game-info', () => {
    it('rejects invalid address', async () => {
      const { hre } = makeHre();
      await expect(actions['task:game-info']({ address: 'nope' }, hre)).rejects.toThrow('not an address');
    });

    it.each([
      [0n, 'WaitingForPlayers'],
      [1n, 'PlayerOnePlayed'],
      [2n, 'PlayerTwoPlayed'],
      [3n, 'WaitingForWinner'],
      [4n, 'Resolved'],
    ])('prints state %s as %s', async (state, name) => {
      const { hre } = makeHre({ state });
      await actions['task:game-info']({ address: ADDR }, hre);
      expect(log).toHaveBeenCalledWith(`state: ${name}`);
      expect(log).toHaveBeenCalledWith('winnerAddress: w');
    });
  });

  describe('task:play', () => {
    it('rejects invalid address', async () => {
      const { hre } = makeHre();
      await expect(actions['task:play']({ address: 'x', gesture: '0', signerindex: '0' }, hre)).rejects.toThrow(
        '--address',
      );
    });

    it('rejects non-integer gesture', async () => {
      const { hre } = makeHre();
      await expect(actions['task:play']({ address: ADDR, gesture: 'a', signerindex: '0' }, hre)).rejects.toThrow(
        '--gesture',
      );
    });

    it('rejects invalid signer index', async () => {
      const { hre } = makeHre();
      await expect(actions['task:play']({ address: ADDR, gesture: '1', signerindex: 'b' }, hre)).rejects.toThrow(
        '--signerindex',
      );
      await expect(actions['task:play']({ address: ADDR, gesture: '1', signerindex: '-1' }, hre)).rejects.toThrow(
        '--signerindex',
      );
    });

    it('plays and logs the event', async () => {
      const { hre, contract, input } = makeHre({ state: 0n, logName: 'WaitingForPlayers' });
      await actions['task:play']({ address: ADDR, gesture: '2', signerindex: '1' }, hre);
      expect(input.add8).toHaveBeenCalledWith(2);
      expect(hre.fhevm.createEncryptedInput).toHaveBeenCalledWith(ADDR, '0xs1');
      expect(contract.play).toHaveBeenCalledWith('h0', 'proof');
      expect(log).toHaveBeenCalledWith(
        '[WaitingForPlayers] Game played by 0xplayer with gesture 7 succeeded!',
      );
    });

    it('throws when event is missing', async () => {
      const { hre } = makeHre({ state: 1n, logName: null });
      await expect(actions['task:play']({ address: ADDR, gesture: '0', signerindex: '0' }, hre)).rejects.toThrow(
        'PlayerOnePlayed event not found',
      );
    });
  });

  describe('task:compute-winner', () => {
    it('rejects invalid address', async () => {
      const { hre } = makeHre();
      await expect(actions['task:compute-winner']({ address: 'x' }, hre)).rejects.toThrow('not an address');
    });

    it('computes winner', async () => {
      const { hre, contract } = makeHre({ state: 3n, logName: 'WaitingForWinner' });
      await actions['task:compute-winner']({ address: ADDR }, hre);
      expect(contract.computeWinner).toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith('[WaitingForWinner] Compute winner requested successfully');
    });

    it('throws when event is missing', async () => {
      const { hre } = makeHre({ state: 3n, logName: null });
      await expect(actions['task:compute-winner']({ address: ADDR }, hre)).rejects.toThrow(
        'WaitingForWinner event not found',
      );
    });
  });
});

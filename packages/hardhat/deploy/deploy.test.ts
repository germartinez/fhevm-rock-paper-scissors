import { describe, it, expect, vi } from 'vitest';
import func from './deploy';

function makeHre(address = '0xabc') {
  const deploy = vi.fn().mockResolvedValue({ address });
  const hre = {
    getNamedAccounts: vi.fn().mockResolvedValue({ deployer: '0xdeployer' }),
    deployments: { deploy },
  };
  return { hre, deploy };
}

describe('deploy script', () => {
  it('has id and tags', () => {
    expect(func.id).toBe('deploy_fheRockPaperScissors');
    expect(func.tags).toEqual(['FHERockPaperScissors']);
  });

  it('deploys the factory from the deployer and logs the address', async () => {
    const { hre, deploy } = makeHre('0x123');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await func(hre as never);
    expect(deploy).toHaveBeenCalledWith('FHERockPaperScissorsFactory', {
      from: '0xdeployer',
      log: true,
    });
    expect(log).toHaveBeenCalledWith('FHERockPaperScissorsFactory contract: ', '0x123');
    log.mockRestore();
  });

  it('propagates deployment errors', async () => {
    const { hre, deploy } = makeHre();
    deploy.mockRejectedValue(new Error('fail'));
    await expect(func(hre as never)).rejects.toThrow('fail');
  });
});

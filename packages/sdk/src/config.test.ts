jest.mock(
  "@zama-fhe/relayer-sdk/node",
  () => ({
    SepoliaConfig: { chainId: 11155111, network: "old", aclContractAddress: "0xacl" },
  }),
  { virtual: true },
);

import { NETWORK_CONFIG } from "./config";

describe("NETWORK_CONFIG", () => {
  it("contains the Sepolia entry", () => {
    expect(Object.keys(NETWORK_CONFIG)).toEqual(["11155111"]);
  });

  it("overrides the network and keeps the Sepolia config values", () => {
    const { fheChainConfig } = NETWORK_CONFIG["11155111"];
    expect(fheChainConfig.network).toBe("https://ethereum-sepolia-rpc.publicnode.com");
    expect(fheChainConfig.chainId).toBe(11155111);
    expect((fheChainConfig as any).aclContractAddress).toBe("0xacl");
  });

  it("exposes the factory address", () => {
    expect(NETWORK_CONFIG["11155111"].fheRockPaperScissorsFactoryAddress).toBe(
      "0x87B44cB816dbfd73645c8CE6F2d0807cCBc77E91",
    );
  });

  it("returns undefined for unknown chains", () => {
    expect(NETWORK_CONFIG["1"]).toBeUndefined();
  });
});

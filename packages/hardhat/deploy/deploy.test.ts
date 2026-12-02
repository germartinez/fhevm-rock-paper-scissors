import func from "./deploy";

describe("deploy script", () => {
  it("deploys the factory from the deployer and logs the address", async () => {
    const deploy = jest.fn().mockResolvedValue({ address: "0xabc" });
    const hre: any = {
      getNamedAccounts: jest.fn().mockResolvedValue({ deployer: "0xdeployer" }),
      deployments: { deploy },
    };
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});

    await func(hre);

    expect(deploy).toHaveBeenCalledWith("FHERockPaperScissorsFactory", { from: "0xdeployer", log: true });
    expect(logSpy).toHaveBeenCalledWith("FHERockPaperScissorsFactory contract: ", "0xabc");
    logSpy.mockRestore();
  });

  it("propagates deployment errors", async () => {
    const hre: any = {
      getNamedAccounts: jest.fn().mockResolvedValue({ deployer: "0xd" }),
      deployments: { deploy: jest.fn().mockRejectedValue(new Error("fail")) },
    };
    await expect(func(hre)).rejects.toThrow("fail");
  });

  it("exposes id and tags", () => {
    expect(func.id).toBe("deploy_fheRockPaperScissors");
    expect(func.tags).toEqual(["FHERockPaperScissors"]);
  });
});

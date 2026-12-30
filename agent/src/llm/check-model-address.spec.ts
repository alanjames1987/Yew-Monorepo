import {
  checkModelAddress,
  PrivateModelAddressError,
} from "./check-model-address";

const noDns = () => {
  throw new Error("DNS lookup was not expected");
};

describe("checkModelAddress (agent copy)", () => {
  const saved = process.env.ALLOW_PRIVATE_ADDRESSES;

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.ALLOW_PRIVATE_ADDRESSES;
    } else {
      process.env.ALLOW_PRIVATE_ADDRESSES = saved;
    }
  });

  it("refuses private addresses when ALLOW_PRIVATE_ADDRESSES=false", async () => {
    process.env.ALLOW_PRIVATE_ADDRESSES = "false";
    for (const url of ["http://127.0.0.1:11434", "http://10.0.0.5"]) {
      await expect(checkModelAddress(url, noDns)).rejects.toBeInstanceOf(
        PrivateModelAddressError,
      );
    }
    await expect(
      checkModelAddress("https://203.0.113.10", noDns),
    ).resolves.toBeUndefined();
  });

  it("allows LAN addresses by default but never link-local", async () => {
    delete process.env.ALLOW_PRIVATE_ADDRESSES;
    await expect(
      checkModelAddress("http://192.168.1.30:11434", noDns),
    ).resolves.toBeUndefined();
    await expect(
      checkModelAddress("http://169.254.169.254", noDns),
    ).rejects.toBeInstanceOf(PrivateModelAddressError);
  });
});

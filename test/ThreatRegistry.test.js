const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

async function deploySystem() {
  const [owner, reporter, other] = await ethers.getSigners();
  const registry = await ethers.deployContract("ThreatRegistry");
  const validation = await ethers.deployContract("ThreatValidation", [
    await registry.getAddress(),
  ]);
  await registry.setValidationContract(await validation.getAddress());
  return { owner, reporter, other, registry, validation };
}

describe("ThreatRegistry", function () {
  it("normalizes URLs with the documented rules", async function () {
    const { registry } = await deploySystem();
    const examples = [
      [
        " \tHTTPS://EXAMPLE.COM:443#campaign \n",
        "https://example.com/",
      ],
      [
        "HTTP://EXAMPLE.COM:080?next=Login#fragment",
        "http://example.com/?next=Login",
      ],
      [
        "https://EXAMPLE.com:8443/Case?Query=Keep#remove",
        "https://example.com:8443/Case?Query=Keep",
      ],
      [
        "https://[2001:DB8::1]:443",
        "https://[2001:db8::1]/",
      ],
    ];

    for (const [input, expected] of examples) {
      expect(await registry.normalizeUrl(input)).to.equal(expected);
    }
  });

  it("rejects non-HTTP URLs, credentials, malformed ports, and invalid hosts", async function () {
    const { registry } = await deploySystem();
    const invalidUrls = [
      "ftp://example.com",
      "https:///path",
      "https://user@example.com/",
      "https://example.com:abc/",
      "https://example.com:70000/",
      "https://[2001:db8::1/",
      "https://tést.example/",
    ];

    for (const url of invalidUrls) {
      await expect(registry.normalizeUrl(url)).to.be.reverted;
    }
  });

  it("allows any account to report and assigns unique IDs with Reported status", async function () {
    const { reporter, other, registry } = await deploySystem();
    const firstUrl = "https://university.example/login";
    const secondUrl = "https://university.example/student";

    await expect(registry.connect(reporter).reportUrl(firstUrl))
      .to.emit(registry, "ReportSubmitted")
      .withArgs(
        1,
        ethers.keccak256(ethers.toUtf8Bytes(firstUrl)),
        reporter.address,
        firstUrl
      );
    await registry.connect(other).reportUrl(secondUrl);

    const first = await registry.getReport(1);
    const second = await registry.getReport(2);
    expect(first.id).to.equal(1n);
    expect(first.reporter).to.equal(reporter.address);
    expect(first.status).to.equal(1n);
    expect(second.id).to.equal(2n);
    expect(second.reporter).to.equal(other.address);
    expect(await registry.reportCount()).to.equal(2n);
  });

  it("rejects duplicates after URL normalization", async function () {
    const { registry } = await deploySystem();
    await registry.reportUrl("HTTPS://EXAMPLE.COM:443#first");
    await expect(registry.reportUrl(" https://example.com/ "))
      .to.be.revertedWith("URL already reported");
  });

  it("records the initial Reported status in history and emits its change", async function () {
    const { reporter, registry } = await deploySystem();
    await expect(registry.connect(reporter).reportUrl("https://portal.example/"))
      .to.emit(registry, "StatusChanged")
      .withArgs(1n, 0n, 1n, reporter.address, anyValue);

    const history = await registry.getStatusHistory(1);
    expect(history).to.have.length(1);
    expect(history[0].oldStatus).to.equal(0n);
    expect(history[0].newStatus).to.equal(1n);
    expect(history[0].changedBy).to.equal(reporter.address);
  });

  it("allows only the owner to link the validation contract, and only once", async function () {
    const [owner, other] = await ethers.getSigners();
    const registry = await ethers.deployContract("ThreatRegistry");
    const validation = await ethers.deployContract("ThreatValidation", [
      await registry.getAddress(),
    ]);
    await expect(registry.connect(other).setValidationContract(other.address))
      .to.be.revertedWith("Not owner");
    await registry.setValidationContract(await validation.getAddress());
    await expect(registry.setValidationContract(owner.address))
      .to.be.revertedWith("Validation contract already linked");
  });

  it("allows only the linked validation contract to change status", async function () {
    const { registry, reporter, other } = await deploySystem();
    await registry.connect(reporter).reportUrl("https://portal.example/");

    await expect(registry.connect(reporter).updateStatusFromValidation(1, 2, reporter.address))
      .to.be.revertedWith("Only validation contract");
    await expect(registry.connect(other).updateStatusFromValidation(1, 3, other.address))
      .to.be.revertedWith("Only validation contract");
  });
});

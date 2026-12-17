const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

async function deploySystem() {
  const [admin, reporter, validator1, validator2, validator3, outsider] =
    await ethers.getSigners();
  const registry = await ethers.deployContract("ThreatRegistry");
  const validation = await ethers.deployContract("ThreatValidation", [
    await registry.getAddress(),
  ]);
  await registry.setValidationContract(await validation.getAddress());
  await registry.connect(reporter).reportUrl("https://university.example/login");
  return {
    admin,
    reporter,
    validator1,
    validator2,
    validator3,
    outsider,
    registry,
    validation,
  };
}

describe("ThreatValidation", function () {
  it("starts with threshold three and permits only the admin to manage validators", async function () {
    const { admin, validator1, outsider, validation } = await deploySystem();
    expect(await validation.admin()).to.equal(admin.address);
    expect(await validation.confirmationThreshold()).to.equal(3n);

    await expect(validation.connect(outsider).addValidator(validator1.address))
      .to.be.revertedWith("Not admin");
    await validation.addValidator(validator1.address);
    expect(await validation.authorizedValidators(validator1.address)).to.equal(true);
    await validation.removeValidator(validator1.address);
    expect(await validation.authorizedValidators(validator1.address)).to.equal(false);
    await expect(validation.connect(validator1).confirmReport(1))
      .to.be.revertedWith("Not an authorized validator");
  });

  it("rejects unauthorized confirmations", async function () {
    const { outsider, validation } = await deploySystem();
    await expect(validation.connect(outsider).confirmReport(1))
      .to.be.revertedWith("Not an authorized validator");
  });

  it("prevents the reporter from confirming their own report", async function () {
    const { reporter, validation } = await deploySystem();
    await validation.addValidator(reporter.address);
    await expect(validation.connect(reporter).confirmReport(1))
      .to.be.revertedWith("Reporter cannot validate own report");
  });

  it("allows only one confirmation per validator per report", async function () {
    const { validator1, validation } = await deploySystem();
    await validation.addValidator(validator1.address);
    await validation.connect(validator1).confirmReport(1);
    await expect(validation.connect(validator1).confirmReport(1))
      .to.be.revertedWith("Already confirmed this report");
    expect(await validation.confirmationCount(1)).to.equal(1n);
  });

  it("confirms only after three distinct authorized validators confirm", async function () {
    const {
      registry,
      validator1,
      validator2,
      validator3,
      validation,
    } = await deploySystem();
    await validation.addValidator(validator1.address);
    await validation.addValidator(validator2.address);
    await validation.addValidator(validator3.address);

    await validation.connect(validator1).confirmReport(1);
    expect((await registry.getReport(1)).status).to.equal(2n);
    await validation.connect(validator2).confirmReport(1);
    expect((await registry.getReport(1)).status).to.equal(2n);

    await expect(validation.connect(validator3).confirmReport(1))
      .to.emit(registry, "StatusChanged")
      .withArgs(1n, 2n, 3n, validator3.address, anyValue);
    expect((await registry.getReport(1)).status).to.equal(3n);
    expect(await validation.confirmationCount(1)).to.equal(3n);
  });

  it("allows the admin to set a threshold of at least two", async function () {
    const { admin, validator1, validator2, registry, validation } =
      await deploySystem();
    await expect(validation.setConfirmationThreshold(1))
      .to.be.revertedWith("Threshold must be at least 2");
    await expect(validation.connect(validator1).setConfirmationThreshold(2))
      .to.be.revertedWith("Not admin");

    await validation.connect(admin).setConfirmationThreshold(2);
    await validation.addValidator(validator1.address);
    await validation.addValidator(validator2.address);
    await validation.connect(validator1).confirmReport(1);
    expect((await registry.getReport(1)).status).to.equal(2n);
    await validation.connect(validator2).confirmReport(1);
    expect((await registry.getReport(1)).status).to.equal(3n);
  });

  it("does not allow the admin or one validator to set ConfirmedPhishing directly", async function () {
    const { admin, validator1, registry, validation } = await deploySystem();
    await validation.setConfirmationThreshold(2);
    await validation.addValidator(validator1.address);

    await expect(
      registry.connect(admin).updateStatusFromValidation(1, 3, admin.address)
    ).to.be.revertedWith("Only validation contract");
    await validation.connect(validator1).confirmReport(1);
    expect((await registry.getReport(1)).status).to.equal(2n);
    expect(await validation.confirmationCount(1)).to.equal(1n);
  });

  it("records status history with the validators responsible for each transition", async function () {
    const { reporter, validator1, validator2, validator3, registry, validation } =
      await deploySystem();
    await validation.addValidator(validator1.address);
    await validation.addValidator(validator2.address);
    await validation.addValidator(validator3.address);
    await validation.connect(validator1).confirmReport(1);
    await validation.connect(validator2).confirmReport(1);
    await validation.connect(validator3).confirmReport(1);

    const history = await registry.getStatusHistory(1);
    expect(history).to.have.length(3);
    expect(history[0].oldStatus).to.equal(0n);
    expect(history[0].newStatus).to.equal(1n);
    expect(history[0].changedBy).to.equal(reporter.address);
    expect(history[1].oldStatus).to.equal(1n);
    expect(history[1].newStatus).to.equal(2n);
    expect(history[1].changedBy).to.equal(validator1.address);
    expect(history[2].oldStatus).to.equal(2n);
    expect(history[2].newStatus).to.equal(3n);
    expect(history[2].changedBy).to.equal(validator3.address);
    expect(history[2].changedAt).to.be.greaterThan(0n);
  });
});

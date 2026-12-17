async function main() {
  if (!process.env.SEPOLIA_RPC_URL || !process.env.PRIVATE_KEY) {
    throw new Error("Set SEPOLIA_RPC_URL and PRIVATE_KEY in .env before deployment.");
  }

  const [deployer] = await ethers.getSigners();
  const registry = await ethers.deployContract("ThreatRegistry");
  await registry.waitForDeployment();

  const validation = await ethers.deployContract("ThreatValidation", [
    await registry.getAddress(),
  ]);
  await validation.waitForDeployment();

  const linkTransaction = await registry.setValidationContract(
    await validation.getAddress()
  );
  await linkTransaction.wait();

  console.log("ThreatRegistry:", await registry.getAddress());
  console.log("ThreatValidation:", await validation.getAddress());
  console.log("Admin:", deployer.address);
  console.log("Add these addresses to .env before using the PhishGuard CLI.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

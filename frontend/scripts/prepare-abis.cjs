const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const frontend = path.resolve(__dirname, "..");
const root = path.resolve(frontend, "..");
const hardhatCli = path.join(
  root,
  "node_modules",
  "hardhat",
  "internal",
  "cli",
  "cli.js"
);
const hardhatConfig = path.join(frontend, "hardhat.artifact.config.cjs");

if (!fs.existsSync(hardhatCli)) {
  throw new Error(
    "Hardhat is not installed at the repository root. Run npm.cmd install there first."
  );
}

const compile = spawnSync(
  process.execPath,
  [hardhatCli, "compile", "--config", hardhatConfig],
  { cwd: root, stdio: "inherit" }
);

if (compile.error) {
  throw compile.error;
}
if (compile.status !== 0) {
  process.exitCode = compile.status || 1;
} else {
  const generatedDir = path.join(frontend, "src", "generated");
  fs.mkdirSync(generatedDir, { recursive: true });

  for (const [source, target] of [
    [
      path.join(root, "artifacts", "contracts", "ThreatRegistry.sol", "ThreatRegistry.json"),
      path.join(generatedDir, "ThreatRegistry.abi.json"),
    ],
    [
      path.join(
        root,
        "artifacts",
        "contracts",
        "ThreatValidation.sol",
        "ThreatValidation.json"
      ),
      path.join(generatedDir, "ThreatValidation.abi.json"),
    ],
  ]) {
    if (!fs.existsSync(source)) {
      throw new Error(`Missing Hardhat artifact: ${source}`);
    }

    const artifact = JSON.parse(fs.readFileSync(source, "utf8"));
    if (!Array.isArray(artifact.abi)) {
      throw new Error(`Hardhat artifact has no ABI: ${source}`);
    }
    fs.writeFileSync(target, `${JSON.stringify(artifact.abi, null, 2)}\n`);
  }

  console.log("Copied ThreatRegistry and ThreatValidation ABIs from Hardhat artifacts.");
}

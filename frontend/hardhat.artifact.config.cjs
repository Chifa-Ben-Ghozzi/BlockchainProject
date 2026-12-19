const path = require("node:path");

const root = path.resolve(__dirname, "..");

module.exports = {
  solidity: "0.8.24",
  paths: {
    root,
    sources: path.join(root, "contracts"),
    tests: path.join(root, "test"),
    cache: path.join(root, "cache"),
    artifacts: path.join(root, "artifacts"),
  },
};

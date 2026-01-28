/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  testPathIgnorePatterns: ["/node_modules/", "/dist/"],
  setupFiles: ["<rootDir>/tests/setup.ts"],
  maxWorkers: 1, // Run tests sequentially to avoid BigInt serialization issues
  collectCoverageFrom: [
    "contracts/*/src/**/*.ts",
    "!dist/**"
  ]
};

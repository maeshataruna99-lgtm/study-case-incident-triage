const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");

/**
 * Konfigurasi Jest untuk menjalankan automated tests di folder /tests
 * terhadap modul backend TypeScript pada Turborepo monorepo.
 */
module.exports = {
  testEnvironment: "node",
  rootDir,
  roots: ["<rootDir>/tests"],
  testMatch: ["**/*.test.ts"],
  moduleDirectories: ["node_modules", path.resolve(__dirname, "node_modules")],
  clearMocks: true,
  transform: {
    "^.+\\.ts$": [
      require.resolve("ts-jest"),
      {
        tsconfig: {
          target: "ES2022",
          module: "CommonJS",
          moduleResolution: "Node",
          esModuleInterop: true,
          strict: true,
          skipLibCheck: true,
          baseUrl: rootDir,
          paths: {
            "*": [
              path.resolve(rootDir, "node_modules/*"),
              path.resolve(rootDir, "node_modules/@types/*"),
              path.resolve(__dirname, "node_modules/*"),
              path.resolve(__dirname, "node_modules/@types/*"),
            ],
          },
          typeRoots: [
            path.resolve(rootDir, "node_modules/@types"),
            path.resolve(__dirname, "node_modules/@types"),
          ],
        },
      },
    ],
  },
};

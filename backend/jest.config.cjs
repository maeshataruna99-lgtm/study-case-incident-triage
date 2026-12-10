const path = require("node:path");

/**
 * Konfigurasi Jest untuk menjalankan automated tests di folder /tests
 * terhadap modul backend TypeScript.
 */
module.exports = {
  testEnvironment: "node",
  rootDir: "..",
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
          baseUrl: path.resolve(__dirname, ".."),
          paths: {
            "*": [
              path.resolve(__dirname, "node_modules/*"),
              path.resolve(__dirname, "node_modules/@types/*"),
            ],
          },
          typeRoots: [path.resolve(__dirname, "node_modules/@types")],
        },
      },
    ],
  },
};

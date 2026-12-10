/**
 * Konfigurasi Jest untuk menjalankan automated tests di folder /tests
 * terhadap modul backend TypeScript.
 */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  rootDir: "..",
  roots: ["<rootDir>/tests"],
  testMatch: ["**/*.test.ts"],
  moduleDirectories: ["node_modules", "<rootDir>/backend/node_modules"],
  clearMocks: true,
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      {
        tsconfig: "<rootDir>/backend/tsconfig.json",
      },
    ],
  },
};

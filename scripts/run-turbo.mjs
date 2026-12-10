import { spawn } from "node:child_process";

/**
 * Wrapper Turborepo agar perintah `npm start`, `npm start dev`, maupun `npm start build`
 * dapat langsung menjalankan seluruh workspace (backend & frontend) lintas OS.
 */
const allowedTasks = new Set(["dev", "build", "test"]);
const requestedTask = process.argv[2] && allowedTasks.has(process.argv[2]) ? process.argv[2] : "dev";
const turboArgs = ["turbo", "run", requestedTask];

if (requestedTask === "dev") {
  turboArgs.push("--concurrency=2");
}

const child = spawn("npx", turboArgs, {
  stdio: "inherit",
  shell: true,
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});

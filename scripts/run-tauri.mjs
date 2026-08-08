import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const tauriCli = resolve(projectRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");
const childEnv = { ...process.env };

// Локально тяжёлый Rust-кэш хранится вне проекта. В CI оставляем Cargo путь по
// умолчанию: tauri-action должен найти и прикрепить собранные bundle-файлы.
if (!childEnv.CARGO_TARGET_DIR && !childEnv.CI) {
  childEnv.CARGO_TARGET_DIR = resolve(tmpdir(), "serverdeck-cargo-target");
}

const child = spawn(process.execPath, [tauriCli, ...process.argv.slice(2)], {
  cwd: projectRoot,
  stdio: "inherit",
  env: childEnv
});

child.on("error", (error) => {
  console.error("Не удалось запустить Tauri:", error.message);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal) {
    console.error("Tauri остановлен сигналом " + signal);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
});

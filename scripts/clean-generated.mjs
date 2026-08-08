import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const targets = ["dist", "src-tauri/target"];
const externalCargoTarget = process.env.CARGO_TARGET_DIR || resolve(tmpdir(), "serverdeck-cargo-target");

if (process.argv.includes("--all")) {
  targets.push("node_modules");
}

for (const relativePath of targets) {
  const target = resolve(projectRoot, relativePath);
  if (!existsSync(target)) {
    console.log("Пропущено: " + relativePath + " не существует");
    continue;
  }
  rmSync(target, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 });
  console.log("Удалено: " + relativePath);
}

if (existsSync(externalCargoTarget)) {
  rmSync(externalCargoTarget, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 });
  console.log("Удалён внешний Rust-кэш: " + externalCargoTarget);
}

console.log("Очистка завершена.");

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(projectRoot, path), "utf8");
const packageJson = JSON.parse(read("package.json"));
const packageLock = JSON.parse(read("package-lock.json"));
const tauriConfig = JSON.parse(read("src-tauri/tauri.conf.json"));
const cargoToml = read("src-tauri/Cargo.toml");
const cargoLock = read("src-tauri/Cargo.lock");
const settingsView = read("src/views/SettingsView.tsx");
const version = packageJson.version;

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Некорректная версия приложения: ${version}`);
}

const packageLockVersion = packageLock.packages?.[""]?.version;
const cargoTomlVersion = cargoToml.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const cargoLockVersion = cargoLock.match(/\[\[package\]\]\nname = "serverdeck"\nversion = "([^"]+)"/)?.[1];
const values = {
  "package-lock.json": packageLockVersion,
  "src-tauri/Cargo.toml": cargoTomlVersion,
  "src-tauri/Cargo.lock": cargoLockVersion,
  "src-tauri/tauri.conf.json": tauriConfig.version
};
const mismatches = Object.entries(values).filter(([, value]) => value !== version);

if (mismatches.length) {
  const details = mismatches.map(([path, value]) => `${path}: ${value ?? "не найдена"}`).join("\n");
  throw new Error(`Версия должна быть ${version} во всех manifest-файлах:\n${details}`);
}

if (!settingsView.includes(`версия ${version}`)) {
  throw new Error(`В SettingsView.tsx не отображается версия ${version}`);
}

console.log(`Release metadata OK: ServerDeck ${version}`);

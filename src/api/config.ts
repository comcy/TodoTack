import fs from "fs/promises";
import path from "path";
import os from "os";

export interface AppConfig {
  todosFile: string; // Pfad zur todos.json
  theme?: string;    // später evtl. fürs Styling
}

const CONFIG_DIR = path.join(os.homedir(), ".todostack");
const CONFIG_FILE = path.join(CONFIG_DIR, "todostackconf.json");

async function ensureConfig(): Promise<AppConfig> {
  try {
    await fs.mkdir(CONFIG_DIR, { recursive: true });

    try {
      const raw = await fs.readFile(CONFIG_FILE, "utf-8");
      return JSON.parse(raw) as AppConfig;
    } catch {
      // Default-Config erstellen
      const defaultConfig: AppConfig = {
        todosFile: path.join(CONFIG_DIR, "todos.json"),
        theme: "default",
      };
      await fs.writeFile(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2), "utf-8");
      return defaultConfig;
    }
  } catch (err) {
    throw new Error("Fehler beim Initialisieren der Config: " + (err as Error).message);
  }
}

export async function loadConfig(): Promise<AppConfig> {
  return ensureConfig();
}

export async function saveConfig(cfg: AppConfig): Promise<void> {
  await fs.writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), "utf-8");
}

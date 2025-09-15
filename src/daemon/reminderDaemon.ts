import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import os from 'os';
import notifier from 'node-notifier';
import { loadConfig } from '../api/config';
import { Todo, migrateRawTodos } from '../api/todoModel';

/*
  Reminder Daemon:
  - Polls todos.json every 30s
  - Sends desktop notifications for todos whose remindAt <= now and not yet delivered
  - Avoids duplicate notifications by storing delivered IDs in a small state file
*/

interface State { delivered: string[]; }
const STATE_FILE = path.join(os.homedir(), '.todostack', 'reminder-state.json');

async function loadState(): Promise<State> {
  try { const raw = await fsp.readFile(STATE_FILE,'utf-8'); return JSON.parse(raw); } catch { return { delivered: [] }; }
}
async function saveState(s: State) { await fsp.writeFile(STATE_FILE, JSON.stringify(s, null, 2), 'utf-8'); }

async function readTodos(todosFile: string): Promise<Todo[]> {
  try { const raw = await fsp.readFile(todosFile,'utf-8'); const data = JSON.parse(raw); if(Array.isArray(data)) return migrateRawTodos(data); } catch {}
  return [];
}

function shouldNotify(t: Todo, now: number): boolean {
  if (!t.remindAt) return false;
  const ms = Date.parse(t.remindAt); if (isNaN(ms)) return false;
  return ms <= now && !t.done; // do not notify done tasks
}

async function notify(t: Todo) {
  notifier.notify({
    title: 'Todo Reminder',
    message: `${t.title}${t.dueAt ? ' (fällig: '+t.dueAt+')' : ''}`.slice(0,200),
    timeout: 10,
  });
}

async function mainLoop(todosFile: string) {
  let state = await loadState();
  async function tick() {
    const now = Date.now();
    const todos = await readTodos(todosFile);
    let changed = false;
    for (const t of todos) {
      if (shouldNotify(t, now) && !state.delivered.includes(t.id)) {
        await notify(t);
        state.delivered.push(t.id);
        changed = true;
      }
    }
    if (changed) await saveState(state);
  }
  await tick();
  setInterval(tick, 30000);
}

async function init() {
  const cfg = await loadConfig();
  console.log('🔔 Reminder Daemon gestartet. Datei:', cfg.todosFile);
  console.log('Prüfe alle 30s auf fällige Erinnerungen...');
  await mainLoop(cfg.todosFile);
}

init().catch(err => {
  console.error('Reminder Daemon Fehler:', err);
  process.exit(1);
});

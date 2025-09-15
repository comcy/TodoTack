import blessed from "neo-blessed";
import fs from "fs/promises";
import { loadConfig } from "../api/config";
import { Todo, migrateRawTodos, serializeTodos, createNewTodo, formatTodoLine, highlightIfReminder } from "../api/todoModel";
import { loadTheme } from "../themes";

let TODOS_FILE: string;

async function readTodos(): Promise<Todo[]> {
  try {
    const data = await fs.readFile(TODOS_FILE, "utf-8");
    const raw = JSON.parse(data);
    if (Array.isArray(raw)) return migrateRawTodos(raw);
    return [];
  } catch {
    return [];
  }
}

async function writeTodos(todos: Todo[]): Promise<void> {
  await fs.writeFile(TODOS_FILE, JSON.stringify(serializeTodos(todos), null, 2), "utf-8");
}

type SortMode = 'created' | 'dueAsc' | 'dueDesc' | 'title';

let currentSort: SortMode = 'created';
type ViewMode = 'all' | 'open' | 'done';
let viewMode: ViewMode = 'all';

function sortTodos(todos: Todo[], mode: SortMode): Todo[] {
  const clone = [...todos];
  switch(mode) {
    case 'dueAsc':
      return clone.sort((a,b)=> (a.dueAt||'').localeCompare(b.dueAt||''));
    case 'dueDesc':
      return clone.sort((a,b)=> (b.dueAt||'').localeCompare(a.dueAt||''));
    case 'title':
      return clone.sort((a,b)=> a.title.localeCompare(b.title));
    case 'created':
    default:
      return clone.sort((a,b)=> a.created_at.localeCompare(b.created_at));
  }
}

interface DateRangeFilter {
  name: string;
  include: (iso: string|null)=> boolean;
}

let dateFilter: DateRangeFilter | null = null;

const dateFilters: DateRangeFilter[] = [
  { name: 'today', include: iso => iso ? sameDay(new Date(iso), new Date()) : false },
  { name: 'week', include: iso => withinDaysForward(iso,7) },
  { name: '14d', include: iso => withinDaysForward(iso,14) },
  { name: 'month', include: iso => withinDaysForward(iso,30) },
  { name: 'overdue', include: iso => iso ? Date.parse(iso) < Date.now() : false },
];

function withinDaysForward(iso: string|null, days: number): boolean {
  if (!iso) return false;
  const target = Date.parse(iso); if (isNaN(target)) return false;
  const now = Date.now();
  const diff = target - now;
  return diff >= 0 && diff <= days*86400000;
}
function sameDay(a: Date, b: Date): boolean { return a.toDateString() === b.toDateString(); }

// Selection state
let selectedIndex = 0;

function updateDetail(detailBox: blessed.Widgets.BoxElement, todo: Todo | undefined) {
  if (!todo) { detailBox.setContent(''); return; }
  const rows: [string,string][] = [
    ['Titel', todo.title],
    ['Status', todo.done? 'done':'open'],
    ['Due', todo.dueAt? shortDateTimeLocal(todo.dueAt):'-'],
    ['Scopes', todo.scopes.length? todo.scopes.join(', '): '-'],
    ['Reminder', todo.remindAt? shortDateTimeLocal(todo.remindAt):'-'],
    ['Priority', 'P'+todo.priority],
    ['Recur', todo.recur || '-'],
    ['Created', todo.created_at],
    ['Updated', todo.updated_at],
  ];
  const labelWidth = Math.max(...rows.map(r=>r[0].length));
  detailBox.setContent(rows.map(r=> `{bold}${r[0].padEnd(labelWidth)}:{/bold} ${r[1]}`).join('\n'));
}

async function renderTodos(listBox: blessed.Widgets.BoxElement, screen: blessed.Widgets.Screen, filterScopes: string[] = [], detailBox?: blessed.Widgets.BoxElement) {
  const todos = await readTodos();
  let processed = todos;
  if (filterScopes.length) processed = processed.filter(t => filterScopes.every(fs => t.scopes.includes(fs)));
  if (viewMode === 'open') processed = processed.filter(t => !t.done);
  else if (viewMode === 'done') processed = processed.filter(t => t.done);
  if (dateFilter) processed = processed.filter(t => dateFilter!.include(t.dueAt));
  // If overdue filter active, hide done tasks regardless of view mode
  if (dateFilter && dateFilter.name === 'overdue') {
    processed = processed.filter(t => !t.done);
  }
  processed = sortTodos(processed, currentSort);

  if (selectedIndex >= processed.length) selectedIndex = Math.max(0, processed.length - 1);

  // Build single-line concise items
  const lines: string[] = [];
  processed.forEach((t, idx) => {
    const cb = t.done ? '{green-fg}✔{/green-fg}' : ' '; // minimal checkbox
    const prColor = priorityColorLocal(t.priority); const pr = `{${prColor}-fg}P${t.priority}{/${prColor}-fg}`;
    const dueSym = t.dueAt ? shortDueSymbol(t.dueAt) : '-';
    const remind = t.remindAt ? '⏰' : '';
    const recur = t.recur ? '⟳' : '';
    const urgency = computeUrgencyLocal(t.dueAt);
    const urgent = urgency === 'overdue' ? '{red-fg}!{/red-fg}' : (urgency === 'soon' ? '{magenta-fg}~{/magenta-fg}' : '');
    const scopesShort = t.scopes.slice(0,2).map(s=>`@${s}`).join(' ')+(t.scopes.length>2? '…':'');
    let line = `[${cb}] {bold}${truncate(t.title,40)}{/bold} ${pr} ${dueSym} ${scopesShort} ${remind}${recur} ${urgent}`.replace(/\s+/g,' ').trim();
    if (highlightIfReminder(t)) line = `{yellow-bg}{black-fg}${line}{/black-fg}{/yellow-bg}`;
    if (idx === selectedIndex) line = `{inverse}${line}{/inverse}`;
    lines.push(line);
  });
  (listBox as any).todosData = processed;
  listBox.setLabel(` TODOs [View:${viewMode} Sort:${currentSort}${dateFilter? ',Date:'+dateFilter.name: ''}] `);
  listBox.setContent(lines.join('\n'));

  // Scroll keep selected visible
  const boxHeight = (listBox.height as number) - 2;
  const currentScroll = (listBox as any).getScroll();
  if (selectedIndex < currentScroll) listBox.setScroll(selectedIndex);
  else if (selectedIndex >= currentScroll + boxHeight) listBox.setScroll(selectedIndex - boxHeight + 1);
  if (detailBox) updateDetail(detailBox, processed[selectedIndex]);
  screen.render();
}

// Local helpers (duplicate minimal logic to avoid changing model file again)
function shortDateTimeLocal(iso: string): string { try { const d = new Date(iso); if (isNaN(d.getTime())) return iso; const today = new Date(); const sameDay = d.toDateString() === today.toDateString(); const datePart = `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getDate().toString().padStart(2,'0')}`; const timePart = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`; return sameDay ? timePart : `${datePart} ${timePart}`; } catch { return iso; } }
function computeUrgencyLocal(dueAt: string | null): 'none' | 'soon' | 'overdue' { if (!dueAt) return 'none'; const now = Date.now(); const dueMs = Date.parse(dueAt); if (isNaN(dueMs)) return 'none'; if (dueMs < now) return 'overdue'; const hours = (dueMs - now) / 3600000; return hours <= 24 ? 'soon' : 'none'; }
function priorityColorLocal(p: number): string { switch(p){ case 5: return 'red'; case 4: return 'magenta'; case 3: return 'yellow'; case 2: return 'green'; default: return 'blue'; } }
function shortDueSymbol(iso: string): string { try { const d = new Date(iso); if (isNaN(d.getTime())) return '-'; const today = new Date(); if (d.toDateString() === today.toDateString()) return `{gray-fg}${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}{/gray-fg}`; return `{gray-fg}${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getDate().toString().padStart(2,'0')}{/gray-fg}`; } catch { return '-'; } }
function truncate(str: string, max: number): string { return str.length <= max ? str : str.slice(0,max-1) + '…'; }

function showAddTodoFlow(screen: blessed.Widgets.Screen, list: blessed.Widgets.BoxElement, filterScopes: string[]) {
  const formBox = blessed.form({
    parent: screen,
    top: "center",
    left: "center",
    width: "70%",
    height: 15,
    keys: true,
    mouse: true,
    border: { type: "line" },
    label: " Neues TODO ",
    style: { border: { fg: "green" } },
  });

  const labels = ["Titel", "Fällig (YYYY-MM-DD HH:MM optional)", "Scopes (Komma getrennt)", "Erinnerung (YYYY-MM-DD HH:MM optional)"];
  const inputs: blessed.Widgets.TextboxElement[] = [];
  labels.forEach((lab, i) => {
    blessed.text({ parent: formBox, top: 1 + i*2, left: 2, content: lab+":" });
    const input = blessed.textbox({ parent: formBox, top: 1 + i*2, left: 40, height: 1, width: "60%", inputOnFocus: true, style: { focus: { bg: "blue" } } });
    inputs.push(input);
  });
  const status = blessed.text({ parent: formBox, bottom: 1, left: 2, content: "[Enter Speichern | Esc Abbrechen]" });
  screen.append(formBox);
  screen.render();
  inputs[0].focus();

  function close() { formBox.destroy(); screen.render(); }

  formBox.key("escape", () => close());
  formBox.key("enter", async () => {
    const title = inputs[0].getValue().trim();
    if (!title) { status.setContent("Titel erforderlich"); screen.render(); return; }
    const dueRaw = inputs[1].getValue().trim();
    const scopesRaw = inputs[2].getValue().trim();
    const remindRaw = inputs[3].getValue().trim();
    const dueAt = parseDateTimeInput(dueRaw);
    const remindAt = parseDateTimeInput(remindRaw);
    const scopes = scopesRaw ? scopesRaw.split(/[,\s]+/).map(s=>s.trim()).filter(Boolean) : [];
  const todos = await readTodos();
  // Provide default priority (3 = normal) and no recurrence by default
  todos.push(createNewTodo({ title, dueAt, scopes, remindAt, priority: 3, recur: null } as any));
    await writeTodos(todos);
    close();
    await renderTodos(list, screen, filterScopes);
  });
}

function showEditTodoFlow(screen: blessed.Widgets.Screen, list: blessed.Widgets.BoxElement, filterScopes: string[], detailBox?: blessed.Widgets.BoxElement) {
  const todosData: Todo[] = (list as any).todosData || [];
  const todo = todosData[selectedIndex];
  if (!todo) return;

  const formBox = blessed.form({ parent: screen, top: 'center', left: 'center', width: '70%', height: 15, keys: true, mouse: true, border: { type: 'line' }, label: ' TODO bearbeiten ', style: { border: { fg: 'yellow' } } });
  const labels = ["Titel", "Fällig (YYYY-MM-DD HH:MM optional)", "Scopes (Komma)", "Erinnerung (YYYY-MM-DD HH:MM)"];
  const defaults = [todo.title, todo.dueAt? formatForInput(todo.dueAt):'', todo.scopes.join(','), todo.remindAt? formatForInput(todo.remindAt):''];
  const inputs: blessed.Widgets.TextboxElement[] = [];
  labels.forEach((lab,i)=> {
    blessed.text({ parent: formBox, top: 1+i*2, left: 2, content: lab+':' });
    const input = blessed.textbox({ parent: formBox, top: 1+i*2, left: 40, height:1, width:'60%', inputOnFocus:true, style:{ focus:{ bg:'blue' } } });
    input.setValue(defaults[i]);
    inputs.push(input);
  });
  const status = blessed.text({ parent: formBox, bottom:1, left:2, content:'[Enter Speichern | Esc Abbrechen]' });
  screen.append(formBox); screen.render(); inputs[0].focus();
  function close(){ formBox.destroy(); screen.render(); }
  formBox.key('escape', ()=> close());
  formBox.key('enter', async ()=> {
    const title = inputs[0].getValue().trim(); if(!title){ status.setContent('Titel erforderlich'); screen.render(); return; }
    const dueAt = parseDateTimeInput(inputs[1].getValue().trim());
    const scopes = inputs[2].getValue().trim()? inputs[2].getValue().split(/[,\s]+/).map(s=>s.trim()).filter(Boolean): [];
    const remindAt = parseDateTimeInput(inputs[3].getValue().trim());
    const all = await readTodos();
    const idx = all.findIndex(t=> t.id === todo.id);
    if (idx >=0) {
      all[idx] = { ...all[idx], title, dueAt, scopes, remindAt, updated_at: new Date().toISOString() };
      await writeTodos(all);
      close();
      await renderTodos(list, screen, filterScopes, detailBox);
    }
  });
}

function formatForInput(iso: string): string {
  const d = new Date(iso); if (isNaN(d.getTime())) return iso;
  const datePart = `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getDate().toString().padStart(2,'0')}`;
  const timePart = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
  return `${datePart} ${timePart}`;
}

function parseDateTimeInput(input: string): string | null {
  if (!input) return null;
  // Accept YYYY-MM-DD or plus time HH:MM
  const parts = input.trim();
  // Try Date.parse directly if includes time or T
  let isoCandidate = parts;
  if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) {
    isoCandidate = parts + "T00:00:00";
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(parts)) {
    isoCandidate = parts.replace(' ', 'T') + ":00";
  }
  const ms = Date.parse(isoCandidate);
  if (isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

async function main() {
  // Config laden
  const config = await loadConfig();
  const theme = loadTheme(config.theme);
  TODOS_FILE = config.todosFile;

  // Screen + Layout
  const screen = blessed.screen({
    smartCSR: true,
    title: "TODO CLI",
  });

  const box = blessed.box({
    top: "center",
    left: "center",
    width: "90%",
    height: "90%",
    border: { type: "line" },
    style: { border: { fg: theme.colors.border } },
  });

  // Layout split: list area (upper ~70%) + detail panel (bottom)
  const list = blessed.box({
    parent: box,
    label: ' TODOs ',
    top: 0,
    left: 0,
    tags: true,
    width: '100%-2',
    height: '70%',
    keys: true,
    mouse: true,
    scrollable: true,
    alwaysScroll: true,
    border: { type: 'line' },
    scrollbar: { ch: ' ', inverse: true } as any,
    vi: true,
  });

  const detail = blessed.box({
    parent: box,
    label: ' Details ',
    top: '70%+1',
    left: 0,
    width: '100%-2',
    height: '30%-2',
    tags: true,
    border: { type: 'line' },
    scrollable: true,
    alwaysScroll: true,
    keys: true,
  });

  // detail handled via updateDetail inside renderTodos

  screen.append(box);

  // Todos initial rendern
  let activeFilters: string[] = [];
  await renderTodos(list, screen, activeFilters, detail);
  // Auto refresh + Reminder Bell alle 30s
  let lastReminderIds = new Set<string>();
  setInterval(async () => {
    const todos = await readTodos();
    const nowTriggered = todos.filter(t => highlightIfReminder(t)).map(t=>t.id);
    const newOnes = nowTriggered.filter(id => !lastReminderIds.has(id));
    if (newOnes.length) screen.program.bell();
    lastReminderIds = new Set(nowTriggered);
  // interval re-renders including detail
  await renderTodos(list, screen, activeFilters, detail);
  }, 30000);

  // Interaktionen
  // Selection + toggle
  screen.key(['up','k'], async () => { if (selectedIndex > 0) { selectedIndex--; await renderTodos(list, screen, activeFilters, detail); } });
  screen.key(['down','j'], async () => { const data: Todo[] = (list as any).todosData || []; if (selectedIndex < data.length-1) { selectedIndex++; await renderTodos(list, screen, activeFilters, detail); } });
  screen.key(['enter'], async () => { const data: Todo[] = (list as any).todosData || []; const sel = data[selectedIndex]; if (!sel) return; const all = await readTodos(); const idx = all.findIndex(t=> t.id === sel.id); if (idx>=0){ all[idx].done = !all[idx].done; all[idx].updated_at = new Date().toISOString(); await writeTodos(all); await renderTodos(list, screen, activeFilters, detail); } });

  // Shortcuts
  screen.key(["q", "C-c"], () => process.exit(0));
  screen.key("a", async () => {
    showAddTodoFlow(screen, list, activeFilters);
  });
  screen.key("e", async () => { showEditTodoFlow(screen, list as any, activeFilters, detail); });
  screen.key("d", async () => {
    const todosData: Todo[] = (list as any).todosData || [];
    const delTodo = todosData[selectedIndex];
    const yesno = blessed.question({ parent: screen, border:'line', height:'shrink', width:'50%', top:'center', left:'center', label:' Löschen? ' });
    yesno.ask(`TODO "${delTodo.title}" löschen? (y/n)`, async (err: any, answer: any) => {
      if (answer) {
        let all = await readTodos();
        all = all.filter(t=> t.id !== delTodo.id);
        await writeTodos(all);
        if (selectedIndex >= all.length) selectedIndex = Math.max(0, all.length-1);
  await renderTodos(list, screen, activeFilters, detail);
      }
    });
  });
  screen.key("s", async () => {
    const modes: SortMode[] = ['created','dueAsc','dueDesc','title'];
    const next = (modes.indexOf(currentSort)+1)%modes.length; currentSort = modes[next];
  await renderTodos(list, screen, activeFilters, detail);
  });
  screen.key("v", async () => {
    const order: ViewMode[] = ['all','open','done'];
    viewMode = order[(order.indexOf(viewMode)+1)%order.length];
  await renderTodos(list, screen, activeFilters, detail);
  });
  screen.key("t", async () => { dateFilter = dateFilter?.name==='today'? null : dateFilters.find(f=>f.name==='today')!; await renderTodos(list, screen, activeFilters, detail); });
  screen.key("w", async () => { dateFilter = dateFilter?.name==='week'? null : dateFilters.find(f=>f.name==='week')!; await renderTodos(list, screen, activeFilters, detail); });
  screen.key("2", async () => { dateFilter = dateFilter?.name==='14d'? null : dateFilters.find(f=>f.name==='14d')!; await renderTodos(list, screen, activeFilters, detail); });
  screen.key("m", async () => { dateFilter = dateFilter?.name==='month'? null : dateFilters.find(f=>f.name==='month')!; await renderTodos(list, screen, activeFilters, detail); });
  screen.key("o", async () => { dateFilter = dateFilter?.name==='overdue'? null : dateFilters.find(f=>f.name==='overdue')!; await renderTodos(list, screen, activeFilters, detail); });
  screen.key("0", async () => { dateFilter = null; await renderTodos(list, screen, activeFilters, detail); });
  screen.key("f", async () => {
    // Filter by scopes (comma separated)
    const prompt = blessed.prompt({ parent: screen, border: "line", height: "shrink", width: "50%", top: "center", left: "center", label: " Scopes filtern ", tags: true });
    prompt.input("Scopes eingeben (leer = alle)", activeFilters.join(","), async (_err: any, value: string) => {
      activeFilters = value ? value.split(/[,\s]+/).map(s=>s.trim()).filter(Boolean) : [];
  await renderTodos(list, screen, activeFilters, detail);
    });
  });
  screen.key("r", async () => {
  await renderTodos(list, screen, activeFilters, detail);
  });
  screen.key("?", () => {
    const help = blessed.box({
      parent: screen,
      top: 'center', left: 'center', width: '70%', height: '70%',
      border: { type: 'line' },
      label: ' Hilfe ',
      scrollable: true,
      keys: true,
      vi: true,
      tags: true,
      alwaysScroll: true,
      style: { border: { fg: 'magenta' } },
      content: [
        '{bold}Shortcuts{/bold}',
        ' q / Ctrl+C  : Beenden',
        ' a           : Neues Todo',
        ' e           : Bearbeiten',
        ' d           : Löschen',
        ' Enter       : Toggle Done',
        ' v           : View (all/open/done)',
        ' f           : Scope Filter',
  ' t w 2 m o 0  : Datumsfilter (Heute/Woche/14T/Monat/Overdue/Reset)',
        ' s           : Sortieren',
        ' r           : Refresh',
        ' ?           : Hilfe schließen',
        '',
        '{bold}Felder{/bold}',
        ' Priority: P1..P5 (Farben)',
        ' Recur: daily|weekly|monthly|weekdays|custom:3d',
        '',
        '{bold}Legende{/bold}',
  ' ! überfällig, ~ <24h, ⏰ Reminder, ⟳ Wiederkehr',
        '',
        'ESC schließt dieses Fenster.'
      ].join('\n')
    });
    help.focus();
    function close(){ help.destroy(); screen.render(); list.focus(); }
    help.key(['escape','?','q'], close);
    screen.render();
  });

  list.focus();
  screen.render();
}

// Startpunkt
main();

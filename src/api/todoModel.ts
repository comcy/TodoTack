export interface Todo {
  id: string;
  title: string;
  done: boolean;
  created_at: string; // ISO
  updated_at: string; // ISO
  dueAt: string | null; // ISO datetime when due
  scopes: string[]; // tags / groupings
  remindAt: string | null; // ISO datetime to trigger reminder highlighting
  priority: number;
  recur: string | null;
}

export function migrateRawTodos(raw: any[]): Todo[] {
  return raw.map((r) => migrateOne(r));
}

function migrateOne(r: any): Todo {
  // Old shape: {id,title,due,done,created_at,updated_at}
  const dueAt = r.dueAt ?? r.due ?? null;
  const scopes: string[] = Array.isArray(r.scopes)
    ? r.scopes.filter((s: any) => typeof s === 'string')
    : [];
  const remindAt = r.remindAt ?? null;
  return {
    id: String(r.id ?? Date.now().toString()),
    title: String(r.title ?? 'Untitled'),
    done: !!r.done,
    created_at: r.created_at ?? new Date().toISOString(),
    updated_at: r.updated_at ?? new Date().toISOString(),
    dueAt,
    scopes,
    remindAt,
    priority: clampPriority(r.priority),
    recur: r.recur ?? null,
  };
}

export function serializeTodos(todos: Todo[]): any[] {
  return todos.map(t => ({ ...t }));
}

export function createNewTodo(partial: Pick<Todo,'title'|'dueAt'|'scopes'|'remindAt'|'priority'|'recur'>): Todo {
  const now = new Date().toISOString();
  return {
    id: Date.now().toString(),
    title: partial.title,
    done: false,
    created_at: now,
    updated_at: now,
    dueAt: partial.dueAt ?? null,
    scopes: partial.scopes ?? [],
    remindAt: partial.remindAt ?? null,
  priority: clampPriority(partial.priority),
  recur: partial.recur ?? null,
  };
}

export function formatTodoLine(t: Todo): string {
  // Single-line representation for list widget (multi-line was hiding meta)
  const checkbox = t.done ? '{green-fg}[x]{/green-fg}' : '[ ]';
  const due = t.dueAt ? `{gray-fg}${shortDateTime(t.dueAt)}{/gray-fg}` : '-';
  const scopes = t.scopes.length ? t.scopes.map(s => `{blue-fg}@${s}{/blue-fg}`).join(' ') : '-';
  const prColor = priorityColor(t.priority); const pr = `{${prColor}-fg}P${t.priority}{/${prColor}-fg}`;
  const recur = t.recur ? '{cyan-fg}⟳{/cyan-fg}' : '';
  const remind = t.remindAt ? '{yellow-fg}⏰{/yellow-fg}' : '';
  const urgency = computeUrgency(t.dueAt);
  const urgentTag = urgency === 'overdue' ? '{red-fg}!{/red-fg}' : urgency === 'soon' ? '{magenta-fg}~{/magenta-fg}' : '';
  return `${checkbox} {bold}${t.title}{/bold} ${pr} ${due} ${scopes} ${remind}${recur} ${urgentTag}`.replace(/\s+/g,' ').trim();
}

function shortDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    const datePart = `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getDate().toString().padStart(2,'0')}`;
    const timePart = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
    return sameDay ? timePart : `${datePart} ${timePart}`;
  } catch { return iso; }
}

function computeUrgency(dueAt: string | null): 'none' | 'soon' | 'overdue' {
  if (!dueAt) return 'none';
  const now = Date.now();
  const dueMs = Date.parse(dueAt);
  if (isNaN(dueMs)) return 'none';
  if (dueMs < now) return 'overdue';
  const hours = (dueMs - now) / 3600000;
  return hours <= 24 ? 'soon' : 'none';
}

export function highlightIfReminder(t: Todo): boolean {
  if (!t.remindAt) return false;
  const remindMs = Date.parse(t.remindAt);
  if (isNaN(remindMs)) return false;
  return remindMs <= Date.now();
}

function clampPriority(p: any): number { const n = parseInt(p,10); if (isNaN(n)) return 3; return Math.min(5, Math.max(1, n)); }

export function nextRecurrence(todo: Todo): string | null {
  if (!todo.recur || !todo.dueAt) return null;
  const base = new Date(todo.dueAt);
  if (isNaN(base.getTime())) return null;
  switch (todo.recur) {
    case 'daily': base.setDate(base.getDate()+1); break;
    case 'weekly': base.setDate(base.getDate()+7); break;
    case 'monthly': base.setMonth(base.getMonth()+1); break;
    case 'weekdays': {
      do { base.setDate(base.getDate()+1); } while ([0,6].includes(base.getDay()));
      break;
    }
    default: {
      if (todo.recur.startsWith('custom:')) {
        const m = /custom:(\d+)([dw])/i.exec(todo.recur);
        if (m) {
          const amt = parseInt(m[1],10); const unit = m[2];
          if (unit==='d') base.setDate(base.getDate()+amt); else if (unit==='w') base.setDate(base.getDate()+amt*7);
        }
      }
    }
  }
  return base.toISOString();
}

export function cloneForNextOccurrence(todo: Todo): Todo | null {
  const next = nextRecurrence(todo);
  if (!next) return null;
  const now = new Date().toISOString();
  return {
    ...todo,
    id: Date.now().toString(),
    done: false,
    created_at: now,
    updated_at: now,
    dueAt: next,
    remindAt: todo.remindAt ? shiftReminder(todo) : null,
  };
}

function shiftReminder(todo: Todo): string | null {
  if (!todo.remindAt || !todo.dueAt) return null;
  const origDue = Date.parse(todo.dueAt); const origRem = Date.parse(todo.remindAt);
  if (isNaN(origDue) || isNaN(origRem)) return null;
  const delta = origDue - origRem;
  const next = nextRecurrence(todo);
  if (!next) return null;
  const nextDueMs = Date.parse(next);
  return new Date(nextDueMs - delta).toISOString();
}

function priorityColor(p: number): string { switch(p){ case 5: return 'red'; case 4: return 'magenta'; case 3: return 'yellow'; case 2: return 'green'; default: return 'blue'; } }

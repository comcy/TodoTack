import express, { Request, Response } from "express";
import fs from "fs/promises";
import { loadConfig } from './config';
import { Todo, migrateRawTodos, serializeTodos, createNewTodo } from './todoModel';

const app = express();
app.use(express.json());

let TODOS_FILE: string;

async function init() {
  const config = await loadConfig();
  TODOS_FILE = config.todosFile;
}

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

app.get("/todos", async (_: Request, res: Response) => {
  res.json(await readTodos());
});

app.post("/todos", async (req: Request, res: Response) => {
  const todos = await readTodos();
  const newTodo: Todo = createNewTodo({
    title: req.body.title,
    dueAt: req.body.dueAt ?? req.body.due ?? null,
    scopes: Array.isArray(req.body.scopes) ? req.body.scopes : [],
    remindAt: req.body.remindAt ?? null,
    priority: req.body.priority ?? 3,
    recur: req.body.recur ?? null,
  } as any);
  todos.push(newTodo);
  await writeTodos(todos);
  res.status(201).json(newTodo);
});

app.patch("/todos/:id", async (req: Request, res: Response) => {
  let todos = await readTodos();
  const id = req.params.id;
  let todo = todos.find((t) => t.id === id);
  if (!todo) return res.status(404).json({ error: "Not found" });

  const allowed: Partial<Todo> = {} as any;
  if (typeof req.body.title === 'string') allowed.title = req.body.title;
  if ('done' in req.body) allowed.done = !!req.body.done;
  if ('dueAt' in req.body) allowed.dueAt = req.body.dueAt;
  if ('due' in req.body && !('dueAt' in req.body)) allowed.dueAt = req.body.due; // backwards
  if (Array.isArray(req.body.scopes)) allowed.scopes = req.body.scopes;
  if ('remindAt' in req.body) allowed.remindAt = req.body.remindAt;
  if ('priority' in req.body) (allowed as any).priority = req.body.priority;
  if ('recur' in req.body) (allowed as any).recur = req.body.recur;
  Object.assign(todo, allowed, { updated_at: new Date().toISOString() });
  await writeTodos(todos);
  res.json(todo);
});

app.delete("/todos/:id", async (req: Request, res: Response) => {
  let todos = await readTodos();
  todos = todos.filter((t) => t.id !== req.params.id);
  await writeTodos(todos);
  res.status(204).end();
});

init().then(() => {
  app.listen(3000, () => {
    console.log("✅ API läuft auf http://localhost:3000");
  });
});

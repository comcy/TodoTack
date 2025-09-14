import express, { Request, Response } from "express";
import fs from "fs/promises";
import { loadConfig } from './config';
import path from "path";

interface Todo {
  id: string;
  title: string;
  due: string | null;
  done: boolean;
  created_at: string;
  updated_at: string;
}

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
    return JSON.parse(data) as Todo[];
  } catch {
    return [];
  }
}

async function writeTodos(todos: Todo[]): Promise<void> {
  await fs.writeFile(TODOS_FILE, JSON.stringify(todos, null, 2), "utf-8");
}

app.get("/todos", async (_: Request, res: Response) => {
  res.json(await readTodos());
});

app.post("/todos", async (req: Request, res: Response) => {
  const todos = await readTodos();
  const newTodo: Todo = {
    id: Date.now().toString(),
    title: req.body.title,
    due: req.body.due ?? null,
    done: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  todos.push(newTodo);
  await writeTodos(todos);
  res.status(201).json(newTodo);
});

app.patch("/todos/:id", async (req: Request, res: Response) => {
  let todos = await readTodos();
  const id = req.params.id;
  let todo = todos.find((t) => t.id === id);
  if (!todo) return res.status(404).json({ error: "Not found" });

  todo = Object.assign(todo, req.body, {
    updated_at: new Date().toISOString(),
  });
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

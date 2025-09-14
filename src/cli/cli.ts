import blessed from "neo-blessed";
import fs from "fs/promises";
import { loadConfig } from "../api/config";

interface Todo {
  id: string;
  title: string;
  due: string | null;
  done: boolean;
  created_at: string;
  updated_at: string;
}

let TODOS_FILE: string;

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

async function renderTodos(list: blessed.Widgets.ListElement, screen: blessed.Widgets.Screen) {
  const todos = await readTodos();
  list.setItems(
    todos.map(
      (t) =>
        `${t.done ? "{green-fg}✔{/green-fg}" : "{red-fg}✘{/red-fg}"} ${t.title} ${
          t.due ? `[${t.due}]` : ""
        }`
    )
  );
  screen.render();
}

async function main() {
  // Config laden
  const config = await loadConfig();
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
    style: { border: { fg: "cyan" } },
  });

  const list = blessed.list({
    parent: box,
    label: " TODOs ",
    tags: true,
    width: "100%-2",
    height: "100%-2",
    keys: true,
    mouse: true,
    vi: true,
    border: { type: "line" },
    style: {
      selected: { bg: "cyan", fg: "black" },
      item: { hover: { bg: "blue" } },
    },
    scrollbar: {
      ch: " ",
      inverse: true,
    } as any,
  });

  screen.append(box);

  // Todos initial rendern
  await renderTodos(list, screen);

  // Interaktionen
  list.on("select", async (_el: any, index: number) => {
    const todos = await readTodos();
    todos[index].done = !todos[index].done;
    todos[index].updated_at = new Date().toISOString();
    await writeTodos(todos);
    await renderTodos(list, screen);
  });

  // Shortcuts
  screen.key(["q", "C-c"], () => process.exit(0));
  screen.key("a", async () => {
    const prompt = blessed.prompt({
      parent: screen,
      border: "line",
      height: "shrink",
      width: "50%",
      top: "center",
      left: "center",
      label: " Neues TODO ",
      tags: true,
    });

    prompt.input("Titel eingeben:", "", async (_err: any, value: string) => {
      if (value) {
        const todos = await readTodos();
        todos.push({
          id: Date.now().toString(),
          title: value,
          due: null,
          done: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        await writeTodos(todos);
        await renderTodos(list, screen);
      }
    });
  });

  list.focus();
  screen.render();
}

// Startpunkt
main();

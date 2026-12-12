import { beforeEach, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

// The tab row's buttons for mods' side panels (mod.json "panel"), beside Files and Changes.

type Node = { calls: Record<string, unknown[]>; nodes: unknown[] };
class Element implements Node {
  calls: Record<string, unknown[]> = {};
  nodes: unknown[] = [];
  constructor() {
    const proxy: Element = new Proxy(this, {
      get(target, key: string) {
        if (key in target) return target[key as keyof Element];
        return (...args: unknown[]) => {
          target.calls[key] ??= args;
          if (key === "child") target.nodes.push(args[0]);
          if (key === "children") target.nodes.push(...(args[0] as unknown[]));
          if (key === "when" && args[0]) return (args[1] as (el: unknown) => unknown)(proxy);
          return proxy;
        };
      },
    });
    return proxy;
  }
}

const element = () => new Element();
const state: { shared: Record<string, unknown>; files: Record<string, string>; layout: unknown } = { shared: {}, files: {}, layout: null };
const runs: [string, unknown][] = [];
const store = new Map<string, string>();
const herdr = {
  appHome: () => "/home",
  readFile: async (path: string) => {
    if (!(path in state.files)) throw new Error("missing");
    return state.files[path];
  },
};
const path = { move_to: () => path, line_to: () => path, close: () => path, build() {} };
const values = {
  ...herdr,
  View: class {}, div: element, svg: element, image: element, h_flex: element, v_flex: element,
  Button: { new: element }, ScrollHandle: { new: () => ({ scroll_to_item() {} }) },
  PathBuilder: { fill: () => path }, Background: { linear_gradient() {} },
  props: () => ({}), closeOverlay() {},
  spaces: () => [{ id: "s1", active: true, tabs: [{ id: "t1", name: "a", active: true }] }],
  panes: () => [], checking: () => false, run: (command: string, args?: unknown) => runs.push([command, args]),
  openOverlay() {}, theme: () => ({}), window: () => null, settings: () => ({ zoom: 1 }),
  shared: (key: string) => state.shared[key] ?? null, setShared() {}, layout: () => state.layout,
  localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) },
  SIDEBAR: { id: "sidebar" }, DEFAULT_SIDEBAR_WIDTH: 260, expanded: () => true, railWidth: () => 44, sidebarMode: () => "rail",
  sidebarWidthKey: () => "w", resizeSidebar() {}, rememberWidth() {}, toggleSidebar() {}, hideSidebar() {}, showSidebar() {},
  findNode: (n: { id?: string; children?: unknown[] } | null, id: string): unknown => {
    if (!n) return null;
    if (n.id === id) return n;
    for (const c of n.children ?? []) {
      const found = values.findNode(c as { id?: string }, id);
      if (found) return found;
    }
    return null;
  },
};

async function load(file: string, name: string) {
  const source = (await readFile(new URL(`../defaults/mods/sheet-tabs/${file}`, import.meta.url), "utf8"))
    .replace(/^import .*;\n/gm, "").replace(/^export (default )?/gm, "");
  return new Function(...Object.keys(values), `${source}\nreturn ${name};`)(...Object.values(values));
}
const [modPanels, panelMods] = await load("panels.js", "[modPanels, panelMods]");
Object.assign(values, { modPanels, panelMods });
const Tabs = await load("main.js", "Tabs");

function find(el: unknown, id: string): Node | null {
  if (!(el instanceof Object) || !("calls" in el)) return null;
  const node = el as Node;
  if (node.calls.id?.[0] === id) return node;
  for (const child of node.nodes) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// A render context whose spawned work the test can wait for.
const tasks: Promise<void>[] = [];
const cx = { notify() {}, timer: { after() {} }, spawn: (fn: (cx: unknown) => Promise<void>) => tasks.push(fn(cx)) };

// The tab row after it has read the panels of the mods in the side panel.
async function tabs() {
  const view = new Tabs();
  view.init(undefined, cx);
  view.render(cx);
  await Promise.all(tasks.splice(0));
  return view;
}

// Herdr's side panel with the notes mod added to it, shown or hidden, on `active`.
const sidePanel = (hidden: boolean, active: string) => ({
  id: "root",
  children: [{ id: "panel", hidden, children: [{ id: "panel-body", active, children: [{ id: "files" }, { id: "changes" }, { id: "panel-notes" }] }] }],
});

beforeEach(() => {
  runs.length = 0;
  store.clear();
  tasks.length = 0;
  Object.assign(state, { shared: {}, files: {}, layout: null });
});

test("the side panel's mods are its panel- children", () => {
  expect(panelMods({ children: [{ id: "files" }, { id: "panel-notes" }, { id: "changes" }, { id: "panel-later" }] })).toEqual(["notes", "later"]);
  expect(panelMods(null)).toEqual([]);
});

test("mods with a panel are read; others and malformed ones are skipped", async () => {
  state.files = {
    "/home/mods/notes/mod.json": JSON.stringify({ panel: { title: "Notes", icon: "icon.svg" } }),
    "/home/mods/later/mod.json": JSON.stringify({ panel: { title: "Later" } }),
    "/home/mods/plain/mod.json": JSON.stringify({ place: "right" }),
    "/home/mods/bad/mod.json": JSON.stringify({ panel: { title: "  ", icon: "../x.svg" } }),
    "/home/mods/odd/mod.json": "{",
  };
  expect(await modPanels(["later", "notes", "plain", "bad", "odd", "gone"])).toEqual([
    { id: "panel-later", mod: "later", title: "Later", icon: null },
    { id: "panel-notes", mod: "notes", title: "Notes", icon: "mods/notes/icon.svg" },
  ]);
});

test("a mod's panel gets a button only while Herdr has it in the side panel", async () => {
  state.files = {
    "/home/mods/notes/mod.json": JSON.stringify({ panel: { title: "Notes", icon: "icon.svg" } }),
    "/home/mods/later/mod.json": JSON.stringify({ panel: { title: "Later" } }),
  };
  state.layout = sidePanel(true, "files");
  const view = await tabs();
  const row = view.render(cx);
  expect(find(row, "panel-panel-notes")).not.toBeNull();
  expect(find(row, "panel-panel-later")).toBeNull();
});

test("a mod's panel button shows its panel, as Files does", async () => {
  state.files = { "/home/mods/notes/mod.json": JSON.stringify({ panel: { title: "Notes" } }) };
  state.layout = sidePanel(true, "files");
  const view = await tabs();
  runs.length = 0;
  (find(view.render(cx), "panel-panel-notes")!.calls.on_click[0] as (e: unknown, cx: unknown) => void)({}, cx);
  expect(runs).toEqual([["layout.select", { stack: "panel-body", child: "panel-notes" }], ["layout.show", { id: "panel" }]]);
});

test("a mod's count shows on its button while the panel isn't showing it", async () => {
  state.files = { "/home/mods/notes/mod.json": JSON.stringify({ panel: { title: "Notes" } }) };
  state.shared = { "notes.badge": 3 };
  state.layout = sidePanel(true, "files");
  const view = await tabs();
  const text = () => JSON.stringify(find(view.render(cx), "panel-panel-notes"), (k, v) => (k === "calls" ? undefined : v));
  state.layout = sidePanel(true, "panel-notes");
  expect(text()).toContain('"3"');
  state.layout = sidePanel(false, "files");
  expect(text()).toContain('"3"');
  state.layout = sidePanel(false, "panel-notes");
  expect(text()).not.toContain('"3"');
  state.shared = { "notes.badge": 0 };
  state.layout = sidePanel(true, "files");
  expect(text()).not.toContain('"0"');
});

test("nothing is read while no mod is in the side panel", async () => {
  state.layout = { id: "root", children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files", children: [{ id: "files" }, { id: "changes" }] }] }] };
  const view = await tabs();
  view.render(cx);
  expect(tasks).toEqual([]);
  expect(view.modPanels).toEqual([]);
});

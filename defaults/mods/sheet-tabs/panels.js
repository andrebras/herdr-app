import { readdir, readFile } from "fs/promises";
import { appHome } from "herdr";

// The `panel` of each mods/<name>/mod.json: { id, mod, title, icon }. Herdr adds such a mod
// to the side panel as `panel-<name>`, beside Files and Changes. Unreadable or malformed
// ones are skipped.
export async function modPanels() {
  const dir = `${appHome()}/mods`;
  let names;
  try {
    names = (await readdir(dir)).filter((n) => !n.startsWith(".")).sort();
  } catch {
    return [];
  }
  const found = [];
  for (const mod of names) {
    try {
      const p = JSON.parse(await readFile(`${dir}/${mod}/mod.json`, "utf8")).panel;
      if (!p || typeof p !== "object" || typeof p.title !== "string" || !p.title.trim()) continue;
      const icon = typeof p.icon === "string" && /^[\w.-]+\.svg$/.test(p.icon) ? `mods/${mod}/${p.icon}` : null;
      found.push({ id: `panel-${mod}`, mod, title: p.title.trim(), icon });
    } catch {}
  }
  return found;
}

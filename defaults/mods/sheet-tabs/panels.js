import { readFile } from "fs/promises";
import { appHome } from "herdr";

// The mods Herdr has added to the side panel: its `panel-<mod>` children.
export function panelMods(body) {
  return (body?.children ?? []).map(c => c.id).filter(id => id.startsWith("panel-")).map(id => id.slice(6));
}

// Each mod's `panel` from its mod.json, as { id, mod, title, icon }. Unreadable or
// malformed ones are skipped.
export async function modPanels(mods) {
  const found = [];
  for (const mod of mods) {
    try {
      const p = JSON.parse(await readFile(`${appHome()}/mods/${mod}/mod.json`, "utf8")).panel;
      if (!p || typeof p !== "object" || typeof p.title !== "string" || !p.title.trim()) continue;
      const icon = typeof p.icon === "string" && /^[\w.-]+\.svg$/.test(p.icon) ? `mods/${mod}/${p.icon}` : null;
      found.push({ id: `panel-${mod}`, mod, title: p.title.trim(), icon });
    } catch {}
  }
  return found;
}

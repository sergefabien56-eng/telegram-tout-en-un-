import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  currentTheme,
  isThemeName,
  readStoredOwner,
  readStoredTheme,
  readTrustedTheme,
  storeTheme,
  storeThemeOwner,
  themeLabel,
} from "@/lib/theme";

/** Stockage local minimal, conforme à l'API du navigateur. */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

/** Classe DOM minimale (ajout / retrait / bascule). */
class FakeClassList {
  private readonly items = new Set<string>();
  add(...names: string[]) {
    for (const name of names) this.items.add(name);
  }
  remove(...names: string[]) {
    for (const name of names) this.items.delete(name);
  }
  toggle(name: string, force?: boolean) {
    const on = force ?? !this.items.has(name);
    if (on) this.items.add(name);
    else this.items.delete(name);
    return on;
  }
  contains(name: string) {
    return this.items.has(name);
  }
}

function fakeDocument() {
  return {
    documentElement: {
      dataset: {} as Record<string, string>,
      classList: new FakeClassList(),
    },
  } as unknown as Document;
}

describe("thèmes — choix et copie locale", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("document", fakeDocument());
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: query.includes("dark") ? true : false,
        media: query,
      }),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ne connaît que les trois thèmes explicites", () => {
    expect(isThemeName("night")).toBe(true);
    expect(isThemeName("light")).toBe(true);
    expect(isThemeName("dark")).toBe(true);
    // L'ancien choix « système » n'existe plus.
    expect(isThemeName("system")).toBe(false);
    expect(DEFAULT_THEME).toBe("night");
  });

  it("nomme chaque thème pour l'affichage", () => {
    expect(themeLabel("night")).toBe("Bleu nuit / turquoise");
    expect(themeLabel("light")).toBe("Clair");
    expect(themeLabel("dark")).toBe("Sombre");
  });

  it("convertit l'ancien choix « système » en thème explicite", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "system");
    // Le système est en mode sombre (stub ci-dessus).
    expect(readStoredTheme()).toBe("dark");

    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(readStoredTheme()).toBe("light");
  });

  it("ignore une valeur inconnue", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(readStoredTheme()).toBeNull();
  });

  it("enregistre la copie locale et son propriétaire", () => {
    storeTheme("light", "compte-a");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(readStoredOwner()).toBe("compte-a");

    storeThemeOwner("compte-b");
    expect(readStoredOwner()).toBe("compte-b");
    // Changer de propriétaire ne change pas la valeur enregistrée.
    expect(readStoredTheme()).toBe("light");
  });

  it("reprend une copie libre ou rattachée au compte", () => {
    // Copie libre (héritage d'une version antérieure).
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    expect(readTrustedTheme("compte-a")).toBe("light");

    // Copie rattachée au compte courant.
    storeTheme("dark", "compte-a");
    expect(readTrustedTheme("compte-a")).toBe("dark");
  });

  it("ignore une copie appartenant à un autre compte", () => {
    storeTheme("light", "compte-a");
    expect(readTrustedTheme("compte-b")).toBeNull();
  });

  it("applique le thème au document et l'y enregistre", () => {
    applyTheme("night");
    expect(document.documentElement.dataset.theme).toBe("night");
    // Le bleu nuit est un thème sombre : la classe `dark` est posée.
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("night");

    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    applyTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("lit le thème appliqué au document", () => {
    applyTheme("light");
    expect(currentTheme()).toBe("light");
  });
});

describe("thèmes — rendu serveur", () => {
  it("retombe sur le thème par défaut hors navigateur", () => {
    // Le rendu serveur n'a pas de `document` : la fonction doit rester sûre.
    vi.stubGlobal("document", undefined);
    expect(currentTheme()).toBe("night");
    vi.unstubAllGlobals();
  });
});

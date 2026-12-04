import { describe, expect, it } from "vitest";
import {
  ameliorationsDeLaFiche,
  cleProposition,
  detecterAttributMotsCles,
  normaliserPropositionsContenu,
  MOTS_CLES_MAX,
  POINTS_FORTS_ATTENDUS,
} from "@/lib/product-content-assistant";

/** Proposition brute, telle que le modèle peut la renvoyer. */
function brute(
  kind: string,
  text: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind,
    text,
    origin: "deduction",
    reliability: "moyenne",
    reason: "Déduit de la description.",
    ...extra,
  };
}

describe("clé stable d'une proposition", () => {
  it("dépend du texte, pas de la casse ni des espaces", () => {
    expect(cleProposition("points_forts", "  Corps   PVC rigide ")).toBe(
      cleProposition("points_forts", "corps pvc rigide"),
    );
  });

  it("distingue les deux types de contenu", () => {
    expect(cleProposition("points_forts", "Solide")).not.toBe(
      cleProposition("mots_cles", "Solide"),
    );
  });

  it("ignore la ponctuation de fin", () => {
    expect(cleProposition("mots_cles", "Solide.")).toBe(cleProposition("mots_cles", "Solide"));
  });
});

describe("normalisation des propositions de contenu", () => {
  it("ne garde que les deux types de contenu attendus", () => {
    const propositions = normaliserPropositionsContenu([
      brute("points_forts", "Corps rigide"),
      brute("mots_cles", "rigide"),
      brute("description", "Ce texte ne doit pas passer"),
    ]);
    expect(propositions).toHaveLength(2);
    expect(propositions.map((row) => row.kind)).toEqual(["points_forts", "mots_cles"]);
  });

  it("retire une proposition sans texte exploitable", () => {
    const propositions = normaliserPropositionsContenu([
      brute("points_forts", "  "),
      brute("points_forts", "a"),
      brute("points_forts", "Corps rigide"),
    ]);
    expect(propositions).toHaveLength(1);
    expect(propositions[0]?.texte).toBe("Corps rigide");
  });

  it("retire les doublons", () => {
    const propositions = normaliserPropositionsContenu([
      brute("points_forts", "Corps rigide"),
      brute("points_forts", "corps  rigide"),
      brute("points_forts", "Corps rigide."),
    ]);
    expect(propositions).toHaveLength(1);
  });

  it("borne le nombre de points forts", () => {
    const propositions = normaliserPropositionsContenu(
      Array.from({ length: 12 }, (_, index) => brute("points_forts", `Point fort ${index}`)),
    );
    expect(propositions.filter((row) => row.kind === "points_forts")).toHaveLength(
      POINTS_FORTS_ATTENDUS,
    );
  });

  it("borne le nombre de mots-clés", () => {
    const propositions = normaliserPropositionsContenu(
      Array.from({ length: 30 }, (_, index) => brute("mots_cles", `mot-clé ${index}`)),
    );
    expect(propositions.filter((row) => row.kind === "mots_cles")).toHaveLength(MOTS_CLES_MAX);
  });

  it("n'exclut pas les autres types quand la première catégorie est pleine", () => {
    const propositions = normaliserPropositionsContenu([
      ...Array.from({ length: 6 }, (_, index) => brute("points_forts", `Point ${index}`)),
      brute("mots_cles", "rigide"),
    ]);
    expect(propositions.filter((row) => row.kind === "mots_cles")).toHaveLength(1);
  });

  it("ne rend jamais une proposition refusée", () => {
    const cle = cleProposition("points_forts", "Corps rigide");
    const propositions = normaliserPropositionsContenu(
      [brute("points_forts", "Corps rigide"), brute("points_forts", "Deuxième point")],
      { exclusions: [cle] },
    );
    expect(propositions).toHaveLength(1);
    expect(propositions[0]?.texte).toBe("Deuxième point");
  });

  it("ne rend jamais une proposition refusée, même régénérée", () => {
    const cle = cleProposition("mots_cles", "rigide");
    const propositions = normaliserPropositionsContenu([brute("mots_cles", "rigide")], {
      exclusions: [cle.toUpperCase()],
    });
    expect(propositions).toEqual([]);
  });

  it("accepte une réponse enveloppée dans « content »", () => {
    const propositions = normaliserPropositionsContenu({
      content: [brute("points_forts", "Corps rigide")],
    });
    expect(propositions).toHaveLength(1);
  });

  it("ne suppose rien quand la réponse est vide ou illisible", () => {
    expect(normaliserPropositionsContenu(null)).toEqual([]);
    expect(normaliserPropositionsContenu({})).toEqual([]);
    expect(normaliserPropositionsContenu("texte")).toEqual([]);
  });

  it("donne une provenance et une fiabilité lisibles", () => {
    const propositions = normaliserPropositionsContenu([
      brute("points_forts", "Corps rigide", { origin: "photo", reliability: "elevee" }),
      brute("points_forts", "Autre point", { origin: "inconnu", reliability: "bidon" }),
    ]);
    expect(propositions[0]?.origine).toBe("photo");
    expect(propositions[0]?.fiabilite).toBe("elevee");
    expect(propositions[1]?.origine).toBe("inconnu");
    expect(propositions[1]?.fiabilite).toBe("inconnue");
  });

  it("n'invente pas de raison : à défaut, la proposition est signalée comme à relire", () => {
    const propositions = normaliserPropositionsContenu([
      { kind: "points_forts", text: "Corps rigide" },
    ]);
    expect(propositions[0]?.raison).toContain("relisez");
  });
});

describe("améliorations établies par les règles", () => {
  it("ne propose rien quand aucun manque n'est établi", () => {
    const ameliorations = ameliorationsDeLaFiche({
      manques: [],
      nbImages: 6,
      pointsForts: ["a", "b", "c", "d"],
    });
    expect(ameliorations).toEqual([]);
  });

  it("reprend le manque des points forts", () => {
    const ameliorations = ameliorationsDeLaFiche({
      manques: [
        { champ: "points_forts", label: "Points forts", raison: "Quatre puces attendues." },
      ],
      nbImages: 6,
      pointsForts: [],
    });
    expect(ameliorations[0]?.champ).toBe("points_forts");
    expect(ameliorations[0]?.raison).toBe("Quatre puces attendues.");
  });

  it("recommande des images sans pretendre les produire", () => {
    const ameliorations = ameliorationsDeLaFiche({
      manques: [],
      nbImages: 1,
      pointsForts: ["a", "b", "c", "d"],
    });
    const images = ameliorations.find((row) => row.champ === "images");
    expect(images?.raison).toContain("1 image(s)");
    expect(images?.proposition).toContain("chercher des images");
  });

  it("ne dit pas à MIMI d'inventer un poids", () => {
    const ameliorations = ameliorationsDeLaFiche({
      manques: [{ champ: "product_weight", label: "Poids", raison: "Obligatoire." }],
      nbImages: 6,
      pointsForts: ["a", "b", "c", "d"],
    });
    expect(ameliorations[0]?.proposition).toBeNull();
  });

  it("ne répète pas la même amélioration", () => {
    const ameliorations = ameliorationsDeLaFiche({
      manques: [
        { champ: "images", label: "Images", raison: "Image trop petite." },
        { champ: "images.taille", label: "Images", raison: "Autre image trop petite." },
      ],
      nbImages: 0,
      pointsForts: ["a", "b", "c", "d"],
    });
    expect(ameliorations.filter((row) => row.champ === "images")).toHaveLength(1);
  });
});

describe("détection de l'attribut de mots-clés", () => {
  it("trouve l'attribut, quel que soit le nom du catalogue", () => {
    expect(detecterAttributMotsCles([{ name: "Keywords" }])?.name).toBe("Keywords");
    expect(detecterAttributMotsCles([{ name: "mots-clés" }])?.name).toBe("mots-clés");
    expect(detecterAttributMotsCles([{ name: "Meta_Keywords" }])?.name).toBe("Meta_Keywords");
  });

  it("renvoie null quand la catégorie n'a pas d'attribut de mots-clés", () => {
    expect(detecterAttributMotsCles([{ name: "Brand" }, { name: "Color" }])).toBeNull();
  });

  it("signale un attribut à liste fermée : on ne peut pas y écrire un texte libre", () => {
    const cible = detecterAttributMotsCles([
      { name: "Keywords", options: [{ name: "maison" }, { name: "jardin" }] },
    ]);
    expect(cible?.libre).toBe(false);
  });

  it("considère un attribut sans options comme libre", () => {
    expect(detecterAttributMotsCles([{ name: "Keywords", options: [] }])?.libre).toBe(true);
  });
});

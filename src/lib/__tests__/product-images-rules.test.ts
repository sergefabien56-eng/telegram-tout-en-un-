import { describe, expect, it } from "vitest";
import {
  IMAGE_DIMENSION_MAX,
  IMAGE_DIMENSION_MIN,
  IMAGE_DIMENSION_MIN_API,
  decrireImage,
  estImagePrincipale,
  estLienImage,
  estHotePublic,
  extensionImage,
  nommerImageFichier,
  recommanderImages,
  verifierImages,
  type ImageFiche,
} from "@/lib/product-images-rules";

/**
 * Règles images de Jumia.
 *
 * Les seuils proviennent de la documentation officielle (section
 * « Product Creation ») : extensions `[JPEG, JPG, PNG]`, dimensions entre 200
 * et 3000 px sur chaque côté, image principale obligatoire.
 */

function image(overrides: Partial<ImageFiche> = {}): ImageFiche {
  return {
    url: "https://exemple.test/photo.jpg",
    largeur: 1000,
    hauteur: 1000,
    chargee: true,
    ...overrides,
  };
}

describe("extension d'image", () => {
  it("lit l'extension du dernier segment", () => {
    expect(extensionImage("https://exemple.test/photo.jpg")).toBe("jpg");
    expect(extensionImage("https://exemple.test/dossier/photo.JPEG")).toBe("jpeg");
    expect(extensionImage("https://exemple.test/photo.png")).toBe("png");
  });

  it("ignore la requête et l'ancre", () => {
    expect(extensionImage("https://exemple.test/photo.jpg?v=2&t=1")).toBe("jpg");
    expect(extensionImage("https://exemple.test/photo.png#ancre")).toBe("png");
  });

  it("renvoie null quand aucune extension n'est lisible", () => {
    expect(extensionImage("https://exemple.test/photo")).toBeNull();
    expect(extensionImage("https://exemple.test/photo.")).toBeNull();
  });
});

describe("lien d'image", () => {
  it("accepte http et https", () => {
    expect(estLienImage("https://exemple.test/photo.jpg")).toBe(true);
    expect(estLienImage("http://exemple.test/photo.jpg")).toBe(true);
  });

  it("refuse ce qui n'est pas un lien", () => {
    expect(estLienImage("photo.jpg")).toBe(false);
    expect(estLienImage("ftp://exemple.test/photo.jpg")).toBe(false);
    expect(estLienImage("")).toBe(false);
  });
});

describe("contrôle des images", () => {
  it("exige au moins une image", () => {
    const problemes = verifierImages([]);
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("image principale");
  });

  it("refuse plus de 8 images", () => {
    const images = Array.from({ length: 9 }, (_, index) =>
      image({ url: `https://exemple.test/photo${index}.jpg` }),
    );
    const problemes = verifierImages(images);
    expect(problemes.some((row) => row.raison.includes("au plus 8"))).toBe(true);
  });

  it("accepte 8 images", () => {
    const images = Array.from({ length: 8 }, (_, index) =>
      image({ url: `https://exemple.test/photo${index}.jpg` }),
    );
    expect(verifierImages(images)).toHaveLength(0);
  });

  it("refuse une extension que Jumia n'accepte pas", () => {
    const problemes = verifierImages([image({ url: "https://exemple.test/photo.gif" })]);
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("JPEG, JPG et PNG");
  });

  it("accepte JPEG, JPG et PNG", () => {
    for (const extension of ["jpg", "jpeg", "png"]) {
      expect(
        verifierImages([image({ url: `https://exemple.test/photo.${extension}` })]),
      ).toHaveLength(0);
    }
  });

  it("refuse une adresse qui n'est pas un lien", () => {
    const problemes = verifierImages([image({ url: "pas-une-url" })]);
    expect(problemes).toHaveLength(1);
  });

  it("refuse une image que le navigateur n'a pas pu charger", () => {
    const problemes = verifierImages([image({ chargee: false })]);
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("n'a pas pu être chargée");
  });

  it("refuse une image trop petite", () => {
    const problemes = verifierImages([image({ largeur: 100, hauteur: 800 })], {
      avecDimensions: true,
    });
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("500");
  });

  it("applique 500 px et non le plancher de 200 px de l'API", () => {
    // L'API accepte 200 px : le guide officiel impose 500 px, c'est la
    // règle stricte qui s'applique.
    expect(IMAGE_DIMENSION_MIN).toBe(500);
    expect(IMAGE_DIMENSION_MIN_API).toBe(200);
    expect(
      verifierImages([image({ largeur: 300, hauteur: 300 })], { avecDimensions: true }),
    ).toHaveLength(1);
  });

  it("refuse une image trop grande", () => {
    const problemes = verifierImages([image({ largeur: 4000, hauteur: 4000 })], {
      avecDimensions: true,
    });
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("3000");
  });

  it("accepte une image entre 500 et 3000 px", () => {
    expect(
      verifierImages([image({ largeur: 500, hauteur: 1200 })], { avecDimensions: true }),
    ).toHaveLength(0);
  });

  it("accepte les bornes exactes", () => {
    expect(
      verifierImages([image({ largeur: IMAGE_DIMENSION_MIN, hauteur: IMAGE_DIMENSION_MIN })], {
        avecDimensions: true,
      }),
    ).toHaveLength(0);
    expect(
      verifierImages([image({ largeur: IMAGE_DIMENSION_MAX, hauteur: IMAGE_DIMENSION_MAX })], {
        avecDimensions: true,
      }),
    ).toHaveLength(0);
  });

  it("ne mesure pas les dimensions quand le serveur ne les a pas", () => {
    // Le serveur ne va pas chercher l'adresse du vendeur : il ne contrôle
    // donc pas les dimensions, seulement ce qui se vérifie sans requête.
    const problemes = verifierImages([image({ largeur: 10, hauteur: 10 })]);
    expect(problemes).toHaveLength(0);
  });
});

describe("recommandations images", () => {
  it("rappelle le nombre d'images recommandé", () => {
    const recommandations = recommanderImages([image()]);
    expect(recommandations.some((row) => row.includes("6 images"))).toBe(true);
  });

  it("rappelle les exigences de fond de l'image principale", () => {
    const recommandations = recommanderImages([image()]);
    expect(recommandations.some((row) => row.includes("fond blanc"))).toBe(true);
  });

  it("rappelle l'absence de filigrane", () => {
    const recommandations = recommanderImages([image()]);
    expect(recommandations.some((row) => row.includes("filigrane"))).toBe(true);
  });

  it("signale une résolution inférieure au recommandé", () => {
    const recommandations = recommanderImages([image({ largeur: 600, hauteur: 600 })]);
    expect(recommandations.some((row) => row.includes("1000 px"))).toBe(true);
  });

  it("ne recommande rien quand il n'y a pas d'image", () => {
    expect(recommanderImages([])).toHaveLength(0);
  });
});

describe("image principale", () => {
  it("est la première image", () => {
    expect(estImagePrincipale(0)).toBe(true);
    expect(estImagePrincipale(1)).toBe(false);
  });
});

describe("description d'une image", () => {
  it("donne les dimensions quand elles sont connues", () => {
    expect(decrireImage(image({ largeur: 800, hauteur: 600 }))).toBe("800 × 600 px");
  });

  it("signale une adresse injoignable", () => {
    expect(decrireImage(image({ chargee: false }))).toBe("Adresse injoignable");
  });
});

describe("nom de fichier recommandé", () => {
  it("suit la convention Jumia pour l'image principale", () => {
    expect(nommerImageFichier("SKU-123", 0)).toBe("SKU-123.main.jpg");
  });

  it("numérote les images suivantes", () => {
    expect(nommerImageFichier("SKU-123", 2)).toBe("SKU-123.image2.jpg");
  });
});

describe("hôte public (garde-fou anti-SSRF)", () => {
  it("accepte un hôte public", () => {
    expect(estHotePublic("https://cdn.exemple.com/photo.jpg")).toBe(true);
    expect(estHotePublic("https://exemple.test/photo.jpg")).toBe(true);
  });

  it("refuse les adresses locales et privées", () => {
    expect(estHotePublic("http://localhost/photo.jpg")).toBe(false);
    expect(estHotePublic("http://127.0.0.1/photo.jpg")).toBe(false);
    expect(estHotePublic("http://10.0.0.5/photo.jpg")).toBe(false);
    expect(estHotePublic("http://192.168.1.10/photo.jpg")).toBe(false);
    expect(estHotePublic("http://172.16.0.1/photo.jpg")).toBe(false);
    expect(estHotePublic("http://169.254.169.254/photo.jpg")).toBe(false);
    expect(estHotePublic("http://[::1]/photo.jpg")).toBe(false);
  });

  it("refuse les noms de domaine internes", () => {
    expect(estHotePublic("http://serveur.local/photo.jpg")).toBe(false);
    expect(estHotePublic("http://serveur.internal/photo.jpg")).toBe(false);
  });

  it("bloque une image interne dans le contrôle des images", () => {
    const problemes = verifierImages([image({ url: "http://169.254.169.254/photo.jpg" })]);
    expect(problemes).toHaveLength(1);
    expect(problemes[0]?.raison).toContain("interne");
  });
});

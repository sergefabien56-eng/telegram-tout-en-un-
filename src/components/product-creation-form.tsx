"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { MimiProductAssistant } from "@/components/mimi-product-assistant";
import {
  ATTRIBUT_POINTS_FORTS,
  aideDe,
  estObligatoirePourLaFiche as exigeDansLaFiche,
  libelleDe,
} from "@/lib/product-fields";
import {
  IMAGE_NOMBRE_MAX,
  IMAGE_NOMBRE_RECOMMANDE,
  decrireImage,
  estImagePrincipale,
  nommerImageFichier,
  recommanderImages,
  verifierImages,
  type ImageFiche,
} from "@/lib/product-images-rules";
import { controlerFiche, ordonnerAttributs } from "@/lib/product-preparation";
import { detecterAttributMotsCles } from "@/lib/product-content-assistant";
import {
  DEPLOIEMENT_BOUTIQUES_MAX,
  ciblesAReprendre,
  fusionnerResultats,
  type ContenuFiche,
} from "@/lib/product-deployment";
import {
  VARIANTES_NOMBRE_MAX,
  ajouterVariante,
  controlerVariantes,
  detecterAttributVariation,
  deplacerVariante,
  ligneVarianteVide,
  normaliserVariantes,
  retirerVariante,
  type VarianteLigne,
} from "@/lib/product-variants";

type Shop = {
  id: string;
  name: string;
  currency: string;
  remoteShopId: string | null;
  role: string;
};

type Category = {
  code: number;
  name: string;
  completePath: string;
  attributeSetSid: string | null;
  attributeSetName: string | null;
};

type Attribute = {
  sid: string;
  name: string;
  description: string | null;
  /** Type Jumia : 0 texte · 1 zone de texte · 3 multi-sélection · 4 sélection… */
  type: number | null;
  mandatory: boolean;
  variation: boolean;
  options: { name: string; default: boolean }[];
};

type CatalogState = {
  complete: boolean;
  count: number;
  pages: number;
  totalOfPages: number;
  lastSyncAt: string | null;
};

type Publication = {
  id: string;
  sellerSku: string;
  status: string;
  statusLabel: string;
  statusDetail: string;
  feedId: string | null;
  feedStatus: string | null;
  qcStatus: string | null;
  errors: string[];
  submittedAt: string;
  /** Boutique concernée : le suivi se lit boutique par boutique. */
  shopId?: string;
  shopName?: string;
};

type Proposal = {
  field: string;
  label: string;
  value: string | null;
  origin: string;
  reliability: string;
  needsHumanVerification: boolean;
  reason: string;
};

/** Résultat du déploiement pour une boutique. */
type ResultatCible = {
  shopId: string;
  nom: string;
  statut: "envoyee" | "refusee" | "erreur_technique";
  message: string;
  details: string[];
  feedId: string | null;
  publicationId: string | null;
};

/** Vérification d'une boutique avant l'envoi (prévisualisation). */
type VerificationCible = {
  shopId: string;
  nom: string;
  eligible: boolean;
  etat: string;
  message: string;
  details: string[];
  currency: string;
  price: number;
  stock: number;
};

/**
 * Les champs affichés ne sont **pas** une liste supposée : ils sont dérivés
 * de l'ensemble d'attributs réellement renvoyé par Jumia pour la catégorie
 * choisie. Voir `src/lib/product-fields.ts`.
 */

/** Marques « sans marque » reconnues officiellement par Jumia. */
const MARQUES_OFFICIELLES = [
  { code: 1045133, name: "Generic" },
  { code: 1039426, name: "Fashion" },
];

/**
 * « Ajouter un produit ».
 *
 * Le parcours est celui du cahier des charges : une boutique, une fiche
 * rattachée, une **vérification humaine** avant l'envoi, puis l'envoi à
 * Jumia. La publication est asynchrone : on n'affiche jamais « publié » au
 * clic.
 */
export function ProductCreationForm({ shopIdPreselected }: { shopIdPreselected?: string }) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState(shopIdPreselected ?? "");
  /**
   * Boutiques **additionnelles** visées par le déploiement.
   *
   * La boutique de référence (`shopId`) porte le contenu de la fiche ; les
   * autres reçoivent **le même produit**, avec leur propre prix, leur propre
   * stock et leur propre devise.
   */
  const [cibles, setCibles] = useState<string[]>([]);
  /** Personnalisation par boutique : prix et stock réglés pour chacune. */
  const [personnalisations, setPersonnalisations] = useState<
    Record<string, { price: string; stock: string }>
  >({});
  /** Résultats du dernier déploiement, boutique par boutique. */
  const [resultats, setResultats] = useState<ResultatCible[]>([]);
  /**
   * Ce qui a été envoyé, et pour quelles boutiques.
   *
   * Conservé après l'envoi : le formulaire est vidé, mais une **reprise**
   * doit pouvoir renvoyer exactement la même fiche aux boutiques qui ont
   * échoué — pas une fiche recomposée, qui pourrait différer.
   */
  const [dernierEnvoi, setDernierEnvoi] = useState<{
    contenu: ContenuFiche;
    cibles: { shopId: string; price: number; stock: number }[];
  } | null>(null);
  /**
   * Étape du parcours de déploiement.
   *
   * `preparation` : le vendeur remplit la fiche et règle les cibles.
   * `previsualisation` : ce qui sera envoyé est détaillé boutique par
   * boutique, avec la possibilité de revenir en arrière ou de confirmer.
   */
  const [etape, setEtape] = useState<"preparation" | "previsualisation">("preparation");
  /** Vérification des cibles, obtenue par la route de prévisualisation. */
  const [verifications, setVerifications] = useState<VerificationCible[]>([]);
  const [catalogue, setCatalogue] = useState<CatalogState | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryQuery, setCategoryQuery] = useState("");
  const [category, setCategory] = useState<Category | null>(null);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [attributeValues, setAttributeValues] = useState<Record<string, string>>({});

  const [marques, setMarques] = useState<{ code: number; name: string }[]>([]);
  const [brandCode, setBrandCode] = useState("1045133");
  const [brandName, setBrandName] = useState("Generic");

  const [name, setName] = useState("");
  /**
   * Lignes de variantes : la **première** est la fiche mère, les suivantes
   * ses variantes. Jumia regroupe les fiches d'un ensemble sous le SKU de
   * la première (« fill this field with the SellerSKU of the first
   * product »).
   */
  const [variantes, setVariantes] = useState<VarianteLigne[]>([ligneVarianteVide()]);
  const [description, setDescription] = useState("");
  /** Points forts, saisis comme puces (l'ordre compte : ils sont réordonnables). */
  const [pointsForts, setPointsForts] = useState<string[]>([]);
  const [currency, setCurrency] = useState("XOF");
  /** Images de la fiche. La **première** est l'image principale (règle Jumia). */
  const [images, setImages] = useState<ImageFiche[]>([]);
  /** Adresse en cours de saisie pour ajouter une image. */
  const [nouvelleImage, setNouvelleImage] = useState("");

  /** Attributs proposés par MIMI qui attendent une validation humaine. */
  const [propositionsAValider, setPropositionsAValider] = useState<Proposal[]>([]);
  const [validees, setValidees] = useState<Record<string, boolean>>({});
  const [confirmation, setConfirmation] = useState(false);

  const [publications, setPublications] = useState<Publication[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const boutique = useMemo(() => shops.find((shop) => shop.id === shopId) ?? null, [shops, shopId]);

  /* ---------------------------------------------------------------------- */
  /* Variantes                                                               */
  /* ---------------------------------------------------------------------- */

  /**
   * L'attribut de variation de la catégorie, tel que Jumia le déclare dans
   * l'ensemble d'attributs réel (`variation: true`). `null` quand la
   * catégorie n'en porte pas : une seule fiche est alors possible.
   */
  const attributVariation = useMemo(() => detecterAttributVariation(attributes), [attributes]);

  /**
   * Les attributs **partagés** par toutes les fiches de l'ensemble.
   *
   * L'attribut de variation en est exclu : sa valeur change d'une variante
   * à l'autre, elle est saisie dans le bloc « Variantes ».
   */
  const attributsHorsPointsForts = useMemo(
    () =>
      ordonnerAttributs(attributes).filter(
        (attribute) => attribute.name !== ATTRIBUT_POINTS_FORTS && !attribute.variation,
      ),
    [attributes],
  );

  /** La fiche mère porte le SKU, le prix et le stock de la première ligne. */
  const sellerSku = variantes[0]?.sellerSku ?? "";
  const price = variantes[0]?.price ?? "";
  const stock = variantes[0]?.stock ?? "";

  /** Les autres boutiques accessibles : elles peuvent recevoir la fiche. */
  const boutiquesCandidates = useMemo(
    () => shops.filter((shop) => shop.id !== shopId),
    [shops, shopId],
  );

  /** Modifie une ligne de variante. */
  function majVariante(index: number, changement: Partial<VarianteLigne>) {
    setVariantes((prev) =>
      prev.map((ligne, position) => (position === index ? { ...ligne, ...changement } : ligne)),
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Chargements                                                            */
  /* ---------------------------------------------------------------------- */

  const loadShops = useCallback(async () => {
    try {
      const response = await fetch("/api/shops");
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        data?: Shop[];
      } | null;
      if (response.ok && payload?.ok) {
        const disponibles = payload.data ?? [];
        setShops(disponibles);
        // La boutique présélectionnée doit exister : une identifiant inconnu
        // (lien forgé, boutique supprimée) est ignoré, jamais conservé.
        // Aucune boutique n'est choisie d'office : le vendeur choisit celle
        // qui portera le produit.
        setShopId((prev) => (prev && disponibles.some((shop) => shop.id === prev) ? prev : ""));
      }
    } catch {
      setError("Erreur réseau pendant le chargement des boutiques.");
    }
  }, []);

  const loadCatalog = useCallback(
    async (query: string) => {
      if (!shopId) return;
      try {
        const response = await fetch(
          `/api/shops/${shopId}/catalogue/referentiel?type=categories&q=${encodeURIComponent(query)}`,
        );
        const payload = (await response.json().catch(() => null)) as {
          ok?: boolean;
          data?: { categories?: Category[]; state?: CatalogState };
        } | null;
        if (response.ok && payload?.ok && payload.data) {
          setCategories(payload.data.categories ?? []);
          setCatalogue(payload.data.state ?? null);
        }
      } catch {
        setError("Erreur réseau pendant la lecture du référentiel.");
      }
    },
    [shopId],
  );

  const loadAttributes = useCallback(
    async (code: number) => {
      if (!shopId) return;
      try {
        const response = await fetch(
          `/api/shops/${shopId}/catalogue/referentiel?type=attributs&category=${code}`,
        );
        const payload = (await response.json().catch(() => null)) as {
          ok?: boolean;
          data?: { attributes?: Attribute[] };
          error?: string;
        } | null;
        if (!response.ok || !payload?.ok) {
          setAttributes([]);
          setError(payload?.error ?? "Lecture des attributs impossible.");
          return;
        }
        const nouveaux = payload.data?.attributes ?? [];
        setAttributes(nouveaux);
        // Les lignes de variantes suivent l'attribut de variation réel de la
        // catégorie : sans lui, une seule fiche est possible.
        setVariantes((prev) => normaliserVariantes(prev, detecterAttributVariation(nouveaux)));
      } catch {
        setError("Erreur réseau pendant la lecture des attributs.");
      }
    },
    [shopId],
  );

  /**
   * Suivi des demandes, **toutes boutiques confondues**.
   *
   * Un déploiement multi-boutique produit une demande par boutique : les
   * lire côte à côte, avec le nom de la boutique, est la seule façon de
   * suivre chacune d'elles indépendamment.
   */
  const loadPublications = useCallback(async () => {
    try {
      const response = await fetch("/api/produits/publications");
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        data?: { publications?: Publication[] };
      } | null;
      if (response.ok && payload?.ok) setPublications(payload.data?.publications ?? []);
    } catch {
      // La liste reste vide : aucun chiffre n'est inventé.
    }
  }, []);

  useEffect(() => {
    void loadShops();
  }, [loadShops]);

  useEffect(() => {
    void loadCatalog(categoryQuery);
    void loadPublications();
  }, [loadCatalog, loadPublications, categoryQuery]);

  useEffect(() => {
    if (!shopId) return;
    void fetch(`/api/shops/${shopId}/catalogue/referentiel?type=marques`)
      .then((response) => response.json())
      .then((payload: { ok?: boolean; data?: { marques?: { code: number; name: string }[] } }) => {
        if (payload.ok && payload.data?.marques) setMarques(payload.data.marques);
      })
      .catch(() => setMarques([]));
  }, [shopId]);

  useEffect(() => {
    if (boutique?.currency) setCurrency(boutique.currency);
  }, [boutique]);

  // Pendant un rechargement en arrière-plan, l'état avance tout seul.
  useEffect(() => {
    if (!catalogue || catalogue.complete) return;
    const timer = setInterval(() => void loadCatalog(categoryQuery), 5000);
    return () => clearInterval(timer);
  }, [catalogue, categoryQuery, loadCatalog]);

  /* ---------------------------------------------------------------------- */
  /* Actions                                                                */
  /* ---------------------------------------------------------------------- */

  async function refreshCatalog() {
    if (!shopId) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch(`/api/shops/${shopId}/catalogue/referentiel`, {
        method: "POST",
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        data?: { message?: string };
      } | null;
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "Rechargement impossible.");
        return;
      }
      setMessage(payload.data?.message ?? "Rechargement du référentiel lancé en arrière-plan.");
    } catch {
      setError("Erreur réseau pendant le rechargement.");
    } finally {
      setBusy(false);
    }
  }

  function choisirCategorie(choix: Category) {
    setCategory(choix);
    setAttributeValues({});
    setAttributes([]);
    setPropositionsAValider([]);
    setValidees({});
    void loadAttributes(choix.code);
  }

  /* ---------------------------------------------------------------------- */
  /* Images                                                                  */
  /* ---------------------------------------------------------------------- */

  /** Ajoute une image à la fin de la liste. */
  function ajouterImage(url: string, attribution?: string | null) {
    const propre = url.trim();
    if (!propre) return;
    if (images.length >= IMAGE_NOMBRE_MAX) return;
    setImages((prev) => [
      ...prev,
      {
        url: propre,
        largeur: null,
        hauteur: null,
        chargee: null,
        attribution: attribution ?? null,
      },
    ]);
    setNouvelleImage("");
  }

  /** Retire une image. */
  function retirerImage(index: number) {
    setImages((prev) => prev.filter((_, position) => position !== index));
  }

  /** Déplace une image d'un cran ; la première est l'image principale. */
  function deplacerImage(index: number, delta: number) {
    setImages((prev) => {
      const cible = index + delta;
      if (cible < 0 || cible >= prev.length) return prev;
      const suivant = [...prev];
      const deplacee = suivant[index];
      const echangee = suivant[cible];
      if (deplacee === undefined || echangee === undefined) return prev;
      suivant[index] = echangee;
      suivant[cible] = deplacee;
      return suivant;
    });
  }

  /** Place une image en première position : elle devient l'image principale. */
  function definirPrincipale(index: number) {
    setImages((prev) => {
      if (index === 0) return prev;
      const suivant = [...prev];
      const choisie = suivant[index];
      if (choisie === undefined) return prev;
      suivant.splice(index, 1);
      suivant.unshift(choisie);
      return suivant;
    });
  }

  /** Note le résultat du chargement d'une image (dimensions ou échec). */
  function noterImage(index: number, resultat: { largeur: number; hauteur: number } | "erreur") {
    setImages((prev) =>
      prev.map((image, position) => {
        if (position !== index) return image;
        if (resultat === "erreur") {
          return { ...image, chargee: false, largeur: null, hauteur: null };
        }
        return {
          ...image,
          chargee: true,
          largeur: resultat.largeur,
          hauteur: resultat.hauteur,
        };
      }),
    );
  }

  /**
   * Applique les propositions de MIMI.
   *
   * Les valeurs sont **reprises mais jamais imposées** : le vendeur peut les
   * corriger. Les propositions de poids et de matériau exigent une
   * validation explicite avant l'envoi.
   */
  function appliquerPropositions(propositions: Proposal[]) {
    const avecValeur = propositions.filter((row) => row.value !== null);
    setAttributeValues((prev) => {
      const suivant = { ...prev };
      for (const row of avecValeur) {
        if (suivant[row.field] === undefined || suivant[row.field] === "") {
          suivant[row.field] = row.value as string;
        }
      }
      return suivant;
    });
    const aValider = propositions.filter((row) => row.needsHumanVerification);
    setPropositionsAValider(aValider);
    setValidees({});
    setConfirmation(false);
  }

  /**
   * Reprise **contrôlée** : on ne renvoie que les boutiques dont l'envoi a
   * échoué **de notre côté** (réseau, quota, plateforme).
   *
   * Les boutiques déjà servies ne sont pas réessayées : le serveur refuse
   * de toute façon un SKU déjà envoyé, et le double envoi créerait deux
   * fiches concurrentes chez Jumia. Les boutiques **refusées** ne sont pas
   * reprises non plus : leur refus porte sur la fiche, et la même fiche
   * serait refusée de nouveau.
   */
  async function reprendre() {
    // Les règles sont partagées avec le serveur : seules les boutiques
    // en échec sont reprises, la boutique de référence est exclue.
    const aReprendre = ciblesAReprendre(resultats, shopId);
    if (aReprendre.length === 0 || !dernierEnvoi) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/produits/deployer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // La fiche **exactement** envoyée la première fois : c'est elle
          // qui est reprise, pas une fiche recomposée.
          contenu: dernierEnvoi.contenu,
          cibles: aReprendre.map((id) => {
            const cible = dernierEnvoi.cibles.find((entry) => entry.shopId === id);
            return cible ?? { shopId: id, price: Number(price), stock: Number(stock) };
          }),
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        data?: {
          resultats?: ResultatCible[];
          resume?: { envoyees: number; refusees: number; erreurs: number; total: number };
        };
      } | null;
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "Reprise impossible.");
        return;
      }
      const reprise = payload.data?.resultats ?? [];
      // Les résultats sont **fusionnés** : une boutique déjà servie garde
      // son résultat, une boutique en échec est remplacée par le nouveau.
      setResultats((prev) => fusionnerResultats(prev, reprise));
      const resume = payload.data?.resume;
      setMessage(
        `Reprise terminée : ${resume?.envoyees ?? 0} boutique(s) sur ${resume?.total ?? 0} ont reçu la demande.`,
      );
      await loadPublications();
    } catch {
      setError("Erreur réseau pendant la reprise.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * La fiche telle qu'elle sera envoyée : un seul endroit la décrit, pour
   * l'aperçu comme pour l'envoi.
   */
  function contenuDeLaFiche() {
    return {
      name,
      description,
      brandCode,
      brandName,
      categoryCode: String(category?.code ?? ""),
      categoryName: category?.name ?? "",
      images: images
        .filter((image) => image.url.trim() !== "")
        .map((image) => ({ url: image.url.trim() })),
      // La fiche mère est toujours identifiée : son SKU est ce qui
      // identifie le produit chez Jumia, même quand la catégorie ne
      // porte pas d'attribut de variation.
      sellerSku: sellerSku.trim(),
      price: Number(price),
      stock: Number(stock),
      // Variantes : la première est la fiche mère. Quand la catégorie
      // n'a pas d'attribut de variation, la fiche reste simple : c'est
      // Jumia qui décide du regroupement, pas l'application.
      variants: attributVariation
        ? variantes.map((ligne) => ({
            valeur: ligne.valeur.trim(),
            sellerSku: ligne.sellerSku.trim(),
            price: Number(ligne.price),
            stock: Number(ligne.stock),
          }))
        : [],
      pointsForts: pointsForts.filter((puce) => puce.trim() !== ""),
      attributes: Object.entries(attributeValues)
        .filter(([, value]) => value.trim() !== "")
        .map(([key, value]) => ({ name: key, value })),
    };
  }

  /** Les boutiques visées, avec leur prix et leur stock. */
  function ciblesDuDeploiement() {
    return [
      { shopId, price: Number(price), stock: Number(stock) },
      ...cibles.map((id) => ({
        shopId: id,
        price: Number(personnalisations[id]?.price ?? price),
        stock: Number(personnalisations[id]?.stock ?? stock),
      })),
    ];
  }

  /**
   * Prévisualise le déploiement : ce que chaque boutique va recevoir, et
   * si elle peut le recevoir. **Rien n'est envoyé** à ce stade.
   */
  async function previsualiser() {
    if (!shopId || !boutique) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/produits/deployer/verifier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contenu: contenuDeLaFiche(),
          cibles: ciblesDuDeploiement(),
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        data?: { verifications?: VerificationCible[] };
      } | null;
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "Vérification impossible.");
        return;
      }
      setVerifications(payload.data?.verifications ?? []);
      setEtape("previsualisation");
    } catch {
      setError("Erreur réseau pendant la vérification.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Déploie la fiche sur toutes les boutiques visées.
   *
   * Chaque boutique est traitée **seule** : le serveur renvoie un résultat
   * par boutique, et l'écran les affiche tels quels — un échec de l'une
   * n'est jamais présenté comme un échec des autres.
   */
  async function envoyer() {
    // Garde-fou : la boutique doit exister dans la liste réellement chargée.
    if (!shopId || !boutique) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    setResultats([]);
    // Ce qui part est mémorisé : une reprise renverra **exactement** la
    // même fiche, même si le formulaire est vidé juste après.
    const contenu = contenuDeLaFiche();
    const cibles = ciblesDuDeploiement();
    setDernierEnvoi({ contenu, cibles });
    try {
      const response = await fetch("/api/produits/deployer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contenu, cibles }),
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        data?: {
          resultats?: ResultatCible[];
          resume?: { envoyees: number; refusees: number; erreurs: number; total: number };
        };
      } | null;
      if (!response.ok || !payload?.ok) {
        setError(payload?.error ?? "Envoi impossible.");
        return;
      }
      const resultats = payload.data?.resultats ?? [];
      setResultats(resultats);
      const resume = payload.data?.resume;
      setMessage(
        resume && resume.total > 0 && resume.envoyees === resume.total
          ? `Demande envoyée pour les ${resume.envoyees} boutique(s). Le produit n'est pas encore publié : le traitement et le contrôle qualité sont en cours.`
          : `Déploiement terminé : ${resume?.envoyees ?? 0} boutique(s) sur ${resume?.total ?? 0} ont reçu la demande.`,
      );
      setEtape("preparation");
      setVerifications([]);
      setName("");
      setVariantes([ligneVarianteVide()]);
      setDescription("");
      setPointsForts([]);
      setImages([]);
      setPropositionsAValider([]);
      setConfirmation(false);
      await loadPublications();
    } catch {
      setError("Erreur réseau pendant l'envoi.");
    } finally {
      setBusy(false);
    }
  }

  async function rafraichir(publicationId: string, boutiqueId?: string) {
    // La demande appartient à **une** boutique : c'est elle qu'on relit
    // chez Jumia, jamais l'ensemble des demandes d'un coup.
    const cible = boutiqueId ?? shopId;
    if (!cible) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/shops/${cible}/produits/publications/${publicationId}`);
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        data?: { publication?: Publication; refreshError?: string | null };
      } | null;
      if (response.ok && payload?.ok && payload.data?.publication) {
        setPublications((prev) =>
          prev.map((row) => (row.id === publicationId ? payload.data!.publication! : row)),
        );
      }
    } catch {
      setError("Erreur réseau pendant le rafraîchissement.");
    } finally {
      setBusy(false);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Rendu                                                                   */
  /* ---------------------------------------------------------------------- */

  // Les attributs affichés, dans l'ordre d'usage, **dérivés du référentiel
  // réel** de la catégorie : aucun champ n'est supposé présent.
  const attributsAffiches = useMemo(() => ordonnerAttributs(attributes), [attributes]);

  /** Jumia exige-t-il les points forts pour cette catégorie ? */
  const categorieExigePointsForts = attributes.some(
    (attribute) => attribute.name === ATTRIBUT_POINTS_FORTS && attribute.mandatory,
  );

  // Contrôle complet, avec **les mêmes règles** que le serveur : ce que
  // l'écran annonce est exactement ce qui sera vérifié à l'envoi.
  const problemes = useMemo(
    () =>
      controlerFiche({
        attributes,
        fiche: { name, description, pointsForts, attributeValues },
        valeursVariation: variantes.map((ligne) => ligne.valeur),
      }),
    [attributes, name, description, pointsForts, attributeValues, variantes],
  );

  // Contrôle des variantes : mêmes règles que le serveur.
  const problemesVariantes = useMemo(
    () =>
      controlerVariantes({
        attributes,
        variantes: variantes.map((ligne) => ({
          valeur: ligne.valeur,
          sellerSku: ligne.sellerSku,
          price: Number(ligne.price),
          stock: Number(ligne.stock),
        })),
      }),
    [attributes, variantes],
  );

  const validationsManquantes = propositionsAValider.filter((row) => validees[row.field] !== true);

  // Contrôle des images : ici on **mesure** réellement chaque image, donc
  // les dimensions sont vérifiées.
  const problemesImages = useMemo(() => verifierImages(images, { avecDimensions: true }), [images]);
  const recommandationsImages = useMemo(() => recommanderImages(images), [images]);

  const complet = Boolean(
    boutique &&
    category &&
    sellerSku.trim() &&
    Number(price) > 0 &&
    images.length > 0 &&
    problemes.length === 0 &&
    problemesVariantes.length === 0 &&
    problemesImages.length === 0 &&
    validationsManquantes.length === 0 &&
    confirmation,
  );

  return (
    <div className="space-y-6">
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
          {message}
        </p>
      ) : null}

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-night">1 · Boutiques</h2>
        <p className="mt-1 text-xs text-muted">
          Un produit est toujours rattaché à une boutique : il est publié sur le compte vendeur de
          cette boutique. La même fiche peut être déployée sur plusieurs boutiques — chacune a son
          prix, son stock et sa devise.
        </p>
        <label className="mt-3 block text-xs font-medium text-muted">
          Boutique de référence
          <select
            value={shopId}
            onChange={(event) => {
              const nouvelleBoutique = event.target.value;
              setShopId(nouvelleBoutique);
              // La nouvelle référence ne peut pas rester une cible : sans
              // cela, la même boutique recevrait la fiche deux fois.
              setCibles((prev) => prev.filter((id) => id !== nouvelleBoutique));
              setCategory(null);
              setAttributes([]);
              setAttributeValues({});
              setPropositionsAValider([]);
              setConfirmation(false);
              setResultats([]);
            }}
            className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
          >
            <option value="">Choisir une boutique…</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>
                {shop.name}
                {shop.remoteShopId ? "" : " (non rattachée à Jumia)"}
              </option>
            ))}
          </select>
        </label>
        {boutique && !boutique.remoteShopId ? (
          <p className="mt-2 flex items-start gap-2 text-xs text-warning">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Cette boutique n&apos;est rattachée à aucune boutique Jumia : rattachez-la avant de
            publier un produit.
          </p>
        ) : null}
        {!boutique && shops.length > 0 ? (
          <p className="mt-2 text-xs text-muted">
            Choisissez la boutique qui portera ce produit : l&apos;envoi est refusé tant
            qu&apos;aucune boutique n&apos;est sélectionnée.
          </p>
        ) : null}

        {/* Boutiques additionnelles : la même fiche, un prix et un stock par
            boutique. Une boutique écartée n'empêche pas les autres de partir.

            Ce bloc est **toujours** affiché. La capacité à envoyer la même
            fiche à plusieurs boutiques en même temps doit se voir dès
            l'arrivée sur la page : l'exiger d'abord le choix d'une
            boutique de référence la rendait invisible — c'est-à-dire
            inexistante pour qui ne la cherchait pas. */}
        <div className="mt-4" data-testid="bloc-cibles">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-night">
              Envoyer la même fiche sur d&apos;autres boutiques
            </p>
            {boutiquesCandidates.length > 0 ? (
              <button
                type="button"
                data-testid="tout-selectionner"
                onClick={() => {
                  setConfirmation(false);
                  setResultats([]);
                  const toutes = boutiquesCandidates
                    .slice(0, DEPLOIEMENT_BOUTIQUES_MAX)
                    .map((shop) => shop.id);
                  setCibles((prev) =>
                    prev.length === boutiquesCandidates.length ? [] : toutes,
                  );
                }}
                className="focusable text-xs font-medium text-muted underline underline-offset-2 hover:text-night"
              >
                {cibles.length === boutiquesCandidates.length
                  ? "Tout désélectionner"
                  : "Tout sélectionner"}
              </button>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted">
            {boutiquesCandidates.length === 0
              ? "Aucune autre boutique accessible : la fiche ne partira que vers la boutique de référence."
              : `${cibles.length} ${cibles.length > 1 ? "boutiques sélectionnées" : "boutique sélectionnée"} sur ${boutiquesCandidates.length} ${boutiquesCandidates.length > 1 ? "disponibles" : "disponible"} · ${DEPLOIEMENT_BOUTIQUES_MAX} au maximum. La même fiche part, avec un prix et un stock propres à chacune.`}
          </p>
          <ul className="mt-2 space-y-2">
            {boutiquesCandidates.map((shop) => {
              const coche = cibles.includes(shop.id);
              const reglages = personnalisations[shop.id];
              return (
                <li
                  key={shop.id}
                  className="rounded-lg border border-border p-3"
                  data-testid="ligne-cible"
                >
                  <label className="flex items-start gap-2 text-xs font-medium text-muted">
                    <input
                      type="checkbox"
                      checked={coche}
                      onChange={(event) => {
                        setConfirmation(false);
                        setResultats([]);
                        setCibles((prev) =>
                          event.target.checked
                            ? [...prev, shop.id].slice(0, DEPLOIEMENT_BOUTIQUES_MAX)
                            : prev.filter((id) => id !== shop.id),
                        );
                      }}
                      className="focusable mt-0.5 h-4 w-4 rounded border-border"
                    />
                    <span>
                      {shop.name}
                      <span className="block text-[11px] font-normal text-muted">
                        {shop.remoteShopId
                          ? `Devise : ${shop.currency}`
                          : "Non rattachée à Jumia : elle sera signalée, sans bloquer les autres."}
                      </span>
                    </span>
                  </label>
                  {coche ? (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="block text-xs font-medium text-muted">
                        Prix ({shop.currency})
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={reglages?.price ?? price}
                          onChange={(event) =>
                            setPersonnalisations((prev) => ({
                              ...prev,
                              [shop.id]: {
                                price: event.target.value,
                                stock: prev[shop.id]?.stock ?? stock,
                              },
                            }))
                          }
                          className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                        />
                      </label>
                      <label className="block text-xs font-medium text-muted">
                        Stock
                        <input
                          type="number"
                          min={0}
                          value={reglages?.stock ?? stock}
                          onChange={(event) =>
                            setPersonnalisations((prev) => ({
                              ...prev,
                              [shop.id]: {
                                price: prev[shop.id]?.price ?? price,
                                stock: event.target.value,
                              },
                            }))
                          }
                          className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                        />
                      </label>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {boutique ? (
            <p
              className="mt-3 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted"
              data-testid="portee-deploiement"
            >
              La fiche partira vers{" "}
              <strong className="font-semibold text-night">
                {boutique.name}
                {cibles.length > 0
                  ? ` + ${cibles.length} autre${cibles.length > 1 ? "s" : ""} boutique${cibles.length > 1 ? "s" : ""}`
                  : ""}
              </strong>
              .
              {cibles.length > 0 ? (
                <>
                  {" "}
                  Chaque boutique reçoit son propre prix et son propre stock.
                </>
              ) : (
                " Cochez d'autres boutiques ci-dessus pour la leur envoyer en même temps."
              )}
            </p>
          ) : null}
        </div>
        {!boutique && shops.length === 0 ? (
          <p className="mt-2 text-xs text-muted">
            Aucune boutique disponible : ajoutez d&apos;abord une boutique Jumia. Un produit doit
            être rattaché à une boutique.
          </p>
        ) : null}
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-night">2 · Préparer la fiche avec MIMI</h2>
        <p className="mt-1 text-xs text-muted">
          Trois parcours possibles. Tout ce que MIMI propose reste modifiable : aucune valeur
          n&apos;est envoyée sans votre accord.
        </p>
        <div className="mt-4">
          <MimiProductAssistant
            shopId={shopId}
            name={name}
            description={description}
            pointsForts={pointsForts}
            attributes={Object.entries(attributeValues)
              .filter(([, value]) => value.trim() !== "")
              .map(([key, value]) => ({ name: key, value }))}
            imagesCourantes={images.map((image) => ({ url: image.url }))}
            variantes={variantes.map((ligne) => ({
              valeur: ligne.valeur,
              sellerSku: ligne.sellerSku,
              price: Number(ligne.price) || 0,
              stock: Number(ligne.stock) || 0,
            }))}
            categoryCode={String(category?.code ?? "")}
            categoryName={category?.name ?? ""}
            onApplyName={setName}
            onApplyDescription={setDescription}
            onApplyProposals={appliquerPropositions}
            onApplyPointsForts={(values) => {
              // Les points forts proposés **complètent** ceux du vendeur :
              // rien n'est écrasé, et les puces restent réordonnables.
              // Le nombre de puces n'est pas plafonné ici : c'est la fiche
              // qui décide, comme pour une saisie à la main.
              setPointsForts((precedent) => {
                const connus = new Set(
                  precedent.map((puce) => puce.trim().toLowerCase()).filter(Boolean),
                );
                for (const valeur of values) {
                  const propre = valeur.trim();
                  if (!propre || connus.has(propre.toLowerCase())) continue;
                  connus.add(propre.toLowerCase());
                  precedent = [...precedent, propre];
                }
                return precedent;
              });
            }}
            onApplyKeywords={(values) => {
              // Les mots-clés ne vont que là où Jumia les attend : un
              // attribut de mots-clés dans la catégorie. Sinon, ils sont
              // proposés mais pas appliqués.
              const cible = detecterAttributMotsCles(attributsAffiches);
              if (!cible) {
                setError(
                  "Cette catégorie ne demande pas de mots-clés : ils ne sont pas ajoutés à la fiche.",
                );
                return;
              }
              if (!cible.libre) {
                setError(
                  `Les mots-clés de « ${cible.name} » se choisissent dans une liste : utilisez le formulaire.`,
                );
                return;
              }
              setAttributeValues((precedent) => {
                // Les mots-clés **complètent** ceux du vendeur : rien n'est
                // écrasé, et les autres attributs sont conservés tels quels.
                const motsCles = new Set(
                  (precedent[cible.name] ?? "")
                    .split(",")
                    .map((mot) => mot.trim().toLowerCase())
                    .filter(Boolean),
                );
                for (const mot of values) {
                  const propre = mot.trim().toLowerCase();
                  if (propre) motsCles.add(propre);
                }
                return { ...precedent, [cible.name]: [...motsCles].join(", ") };
              });
            }}
            onApplyImage={(url, attribution) => {
              // L'image choisie par le vendeur devient l'image principale :
              // c'est la première de la liste, donc celle que Jumia retient.
              setImages((prev) => {
                const suivante = [
                  { url, largeur: null, hauteur: null, chargee: null, attribution },
                  ...prev,
                ];
                return suivante.slice(0, IMAGE_NOMBRE_MAX);
              });
            }}
            onApplyCategory={(choice) =>
              choisirCategorie({
                code: choice.code,
                name: choice.name,
                completePath: choice.completePath,
                attributeSetSid: null,
                attributeSetName: choice.attributeSetName ?? null,
              })
            }
          />
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-night">3 · Catégorie Jumia</h2>
        <p className="mt-1 text-xs text-muted">
          La catégorie détermine les champs <strong>réellement exigés</strong> par Jumia. Elle est
          choisie dans le référentiel réel de la plateforme.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-xs font-medium text-muted">
            Rechercher une catégorie
            <span className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={categoryQuery}
                onChange={(event) => setCategoryQuery(event.target.value)}
                placeholder="ex. sac à main"
                className="focusable w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-sm text-night"
              />
            </span>
          </label>
          <button
            type="button"
            onClick={() => void refreshCatalog()}
            disabled={busy || !shopId}
            className="focusable inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-night hover:bg-surface disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
            Recharger le référentiel
          </button>
        </div>

        {catalogue ? (
          <p className="mt-2 text-xs text-muted">
            Référentiel : {catalogue.count} catégories chargées
            {catalogue.complete
              ? " (chargement complet)"
              : catalogue.pages > 0
                ? ` (chargement en cours : ${catalogue.pages}/${catalogue.totalOfPages || "?"} pages)`
                : " (jamais chargé)"}
            {catalogue.lastSyncAt
              ? ` · dernier chargement ${new Date(catalogue.lastSyncAt).toLocaleString("fr-FR")}`
              : ""}
            . Les catégories proviennent de l&apos;API Jumia Vendor Center.
          </p>
        ) : null}

        {categories.length > 0 ? (
          <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border">
            {categories.map((row) => (
              <li key={row.code}>
                <button
                  type="button"
                  onClick={() => choisirCategorie(row)}
                  className={`focusable w-full px-3 py-2 text-left text-xs hover:bg-surface ${
                    category?.code === row.code ? "bg-primary-50 font-medium" : ""
                  }`}
                >
                  <span className="text-night">{row.name}</span>
                  <span className="block text-[11px] text-muted">{row.completePath}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : shopId ? (
          <p className="mt-3 text-xs text-muted">
            Aucune catégorie ne correspond. Rechargez le référentiel si nécessaire.
          </p>
        ) : null}
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-night">4 · Informations du produit</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-muted">
            Nom du produit
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            {attributVariation ? "SKU vendeur (fiche mère)" : "SKU vendeur"}
            <input
              type="text"
              value={sellerSku}
              onChange={(event) => majVariante(0, { sellerSku: event.target.value })}
              placeholder="Identifiant unique chez vous"
              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Marque
            <select
              value={`${brandCode}|${brandName}`}
              onChange={(event) => {
                const [code, libelle] = event.target.value.split("|");
                setBrandCode(code ?? "");
                setBrandName(libelle ?? "");
              }}
              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
            >
              {[...MARQUES_OFFICIELLES, ...marques].map((marque) => (
                <option key={marque.code} value={`${marque.code}|${marque.name}`}>
                  {marque.name} ({marque.code})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-muted">
              {attributVariation ? "Prix (fiche mère)" : "Prix"}
              <input
                type="number"
                min={0}
                step="0.01"
                value={price}
                onChange={(event) => majVariante(0, { price: event.target.value })}
                className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
              />
            </label>
            <label className="block text-xs font-medium text-muted">
              Devise
              <input
                type="text"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-muted">
            {attributVariation ? "Stock (fiche mère)" : "Stock"}
            <input
              type="number"
              min={0}
              value={stock}
              onChange={(event) => majVariante(0, { stock: event.target.value })}
              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
            />
          </label>
          {/* Variantes : l'ensemble d'attributs de la catégorie peut porter un
              attribut de variation (taille, couleur…). Jumia regroupe alors les
              fiches sous le SKU de la première. */}
          {attributVariation ? (
            <div className="sm:col-span-2" data-testid="bloc-variantes">
              <p className="text-xs font-medium text-muted">
                Variantes{" "}
                <span className="text-[11px] font-normal text-muted">
                  ({variantes.length}/{VARIANTES_NOMBRE_MAX})
                </span>
              </p>
              <p className="mt-1 text-[11px] text-muted">
                Cette catégorie porte un attribut de variation «{" "}
                <strong>{libelleDe(attributVariation)}</strong> » : c&apos;est lui qui distingue les
                fiches. Le SKU de la fiche mère regroupe toutes les variantes, et elles partagent le
                même jeu d&apos;images.
              </p>

              {/* Valeur de variation de la fiche mère. */}
              <label className="mt-3 block text-xs font-medium text-muted">
                Valeur de variation — fiche mère
                {attributVariation.options.length > 0 ? (
                  <select
                    value={variantes[0]?.valeur ?? ""}
                    onChange={(event) =>
                      majVariante(0, { valeur: event.target.value, valeurAuto: false })
                    }
                    className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                  >
                    <option value="">Choisir…</option>
                    {attributVariation.options.map((option) => (
                      <option key={option.name} value={option.name}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={variantes[0]?.valeur ?? ""}
                    onChange={(event) =>
                      majVariante(0, { valeur: event.target.value, valeurAuto: false })
                    }
                    placeholder="Ex. Unique, 50 mm, Bleu"
                    className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                  />
                )}
              </label>

              {variantes.length > 1 ? (
                <ul className="mt-3 space-y-3">
                  {variantes.slice(1).map((ligne, position) => {
                    const index = position + 1;
                    return (
                      <li
                        key={`variante-${index}`}
                        data-testid="ligne-variante"
                        className="rounded-lg border border-border p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-night">Variante {index + 1}</p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setVariantes((prev) => deplacerVariante(prev, index, -1))
                              }
                              disabled={index === 1}
                              aria-label={`Monter la variante ${index + 1}`}
                              className="focusable rounded-lg border border-border p-1.5 text-night hover:bg-surface disabled:opacity-40"
                            >
                              <ArrowUp className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setVariantes((prev) => deplacerVariante(prev, index, 1))
                              }
                              disabled={index === variantes.length - 1}
                              aria-label={`Descendre la variante ${index + 1}`}
                              className="focusable rounded-lg border border-border p-1.5 text-night hover:bg-surface disabled:opacity-40"
                            >
                              <ArrowDown className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setVariantes((prev) => retirerVariante(prev, index))}
                              aria-label={`Supprimer la variante ${index + 1}`}
                              className="focusable rounded-lg border border-border p-1.5 text-danger hover:bg-surface"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <label className="block text-xs font-medium text-muted">
                            Valeur de variation
                            {attributVariation.options.length > 0 ? (
                              <select
                                value={ligne.valeur}
                                onChange={(event) =>
                                  setVariantes((prev) =>
                                    prev.map((item, position) =>
                                      position === index
                                        ? { ...item, valeur: event.target.value, valeurAuto: false }
                                        : item,
                                    ),
                                  )
                                }
                                className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                              >
                                <option value="">Choisir…</option>
                                {attributVariation.options.map((option) => (
                                  <option key={option.name} value={option.name}>
                                    {option.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={ligne.valeur}
                                onChange={(event) =>
                                  setVariantes((prev) =>
                                    prev.map((item, position) =>
                                      position === index
                                        ? { ...item, valeur: event.target.value, valeurAuto: false }
                                        : item,
                                    ),
                                  )
                                }
                                placeholder="Ex. 60 mm, Rouge"
                                className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                              />
                            )}
                          </label>
                          <label className="block text-xs font-medium text-muted">
                            SKU vendeur
                            <input
                              type="text"
                              value={ligne.sellerSku}
                              onChange={(event) =>
                                setVariantes((prev) =>
                                  prev.map((item, position) =>
                                    position === index
                                      ? { ...item, sellerSku: event.target.value }
                                      : item,
                                  ),
                                )
                              }
                              placeholder="Identifiant unique chez vous"
                              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                            />
                          </label>
                          <label className="block text-xs font-medium text-muted">
                            Prix
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={ligne.price}
                              onChange={(event) =>
                                setVariantes((prev) =>
                                  prev.map((item, position) =>
                                    position === index
                                      ? { ...item, price: event.target.value }
                                      : item,
                                  ),
                                )
                              }
                              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                            />
                          </label>
                          <label className="block text-xs font-medium text-muted">
                            Stock
                            <input
                              type="number"
                              min={0}
                              value={ligne.stock}
                              onChange={(event) =>
                                setVariantes((prev) =>
                                  prev.map((item, position) =>
                                    position === index
                                      ? { ...item, stock: event.target.value }
                                      : item,
                                  ),
                                )
                              }
                              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                            />
                          </label>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <button
                type="button"
                onClick={() => setVariantes((prev) => ajouterVariante(prev, attributVariation))}
                disabled={variantes.length >= VARIANTES_NOMBRE_MAX}
                className="focusable mt-3 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-night hover:bg-surface disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Ajouter une variante
              </button>
            </div>
          ) : null}
          {/* Images : plusieurs, avec aperçu, image principale, réordonnancement
              et suppression. Les règles sont celles de Jumia : format JPEG/JPG/PNG,
              entre 200 et 3000 px sur chaque côté. */}
          <div className="sm:col-span-2">
            <p className="text-xs font-medium text-muted">
              Images du produit{" "}
              <span className="text-[11px] font-normal text-muted">
                ({images.length}/{IMAGE_NOMBRE_MAX} — Jumia en recommande {IMAGE_NOMBRE_RECOMMANDE})
              </span>
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Jumia récupère chaque image à son adresse : la <strong>première</strong> est
              l&apos;image principale. Formats acceptés : JPEG, JPG, PNG — entre 500 et 3000 px sur
              chaque côté.
            </p>

            {images.length > 0 ? (
              <ul className="mt-3 space-y-2" data-testid="image-liste">
                {images.map((image, index) => {
                  const principale = estImagePrincipale(index);
                  return (
                    <li
                      key={`${image.url}-${index}`}
                      data-testid="image-liste-item"
                      className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2"
                    >
                      {/* Aperçu : c'est le navigateur qui charge réellement
                          l'image, et qui mesure ses dimensions. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.url}
                        alt={`Image ${index + 1} du produit`}
                        onLoad={(event) =>
                          noterImage(index, {
                            largeur: event.currentTarget.naturalWidth,
                            hauteur: event.currentTarget.naturalHeight,
                          })
                        }
                        onError={() => noterImage(index, "erreur")}
                        className="h-16 w-16 shrink-0 rounded border border-border bg-surface object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] text-muted">{image.url}</p>
                        <p className="text-[11px] text-muted">
                          {principale ? "Image principale" : `Image ${index + 1}`} —{" "}
                          {decrireImage(image)}
                        </p>
                        <p className="text-[11px] text-muted">
                          Nom de fichier conseillé : {nommerImageFichier(sellerSku, index)}
                        </p>
                        {image.attribution ? (
                          <p className="text-[11px] text-muted">
                            Attribution à conserver : « {image.attribution} »
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1">
                        {!principale ? (
                          <button
                            type="button"
                            onClick={() => definirPrincipale(index)}
                            className="focusable rounded-lg border border-border px-2 py-1.5 text-[11px] font-medium text-night hover:bg-surface"
                          >
                            Définir comme principale
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => deplacerImage(index, -1)}
                          disabled={index === 0}
                          aria-label={`Monter l'image ${index + 1}`}
                          className="focusable rounded-lg border border-border p-1.5 text-night hover:bg-surface disabled:opacity-40"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deplacerImage(index, 1)}
                          disabled={index === images.length - 1}
                          aria-label={`Descendre l'image ${index + 1}`}
                          className="focusable rounded-lg border border-border p-1.5 text-night hover:bg-surface disabled:opacity-40"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => retirerImage(index)}
                          aria-label={`Supprimer l'image ${index + 1}`}
                          className="focusable rounded-lg border border-border p-1.5 text-danger hover:bg-surface"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-[11px] text-muted">
                Aucune image : la fiche ne peut pas partir. Jumia exige une image principale.
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-64 flex-1 text-xs font-medium text-muted">
                Ajouter une image (adresse publique)
                <input
                  type="url"
                  value={nouvelleImage}
                  onChange={(event) => setNouvelleImage(event.target.value)}
                  placeholder="https://…/photo.jpg"
                  className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                />
              </label>
              <button
                type="button"
                onClick={() => ajouterImage(nouvelleImage)}
                disabled={nouvelleImage.trim() === "" || images.length >= IMAGE_NOMBRE_MAX}
                className="focusable inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-night hover:bg-surface disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Ajouter
              </button>
            </div>

            {problemesImages.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {problemesImages.map((probleme) => (
                  <li key={probleme.champ} className="text-[11px] text-danger">
                    {probleme.raison}
                  </li>
                ))}
              </ul>
            ) : null}

            {recommandationsImages.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {recommandationsImages.map((recommandation) => (
                  <li key={recommandation} className="text-[11px] text-muted">
                    {recommandation}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <label className="block text-xs font-medium text-muted sm:col-span-2">
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
              className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
            />
            <span className="mt-1 block text-[11px] text-muted">
              Au moins 50 caractères pour un bon score de contenu.
            </span>
          </label>

          {/* Points forts : puces éditables et réordonnables. Jumia les exige
              comme attribut `short_description`, en liste HTML. */}
          <div className="sm:col-span-2">
            <p className="text-xs font-medium text-muted">
              Points forts
              {categorieExigePointsForts ? " (obligatoire)" : ""}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Au moins 4 puces. Décrivez ce qui est visible et vérifiable : un point fort affirmatif
              se vérifie sur la fiche.
            </p>
            <ul className="mt-2 space-y-2">
              {pointsForts.map((puce, index) => (
                <li key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={puce}
                    aria-label={`Point fort ${index + 1}`}
                    onChange={(event) =>
                      setPointsForts((prev) =>
                        prev.map((valeur, position) =>
                          position === index ? event.target.value : valeur,
                        ),
                      )
                    }
                    className="focusable min-w-0 flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPointsForts((prev) => {
                        const suivant = [...prev];
                        const avant = suivant[index - 1];
                        if (avant === undefined) return prev;
                        suivant[index - 1] = suivant[index] as string;
                        suivant[index] = avant;
                        return suivant;
                      })
                    }
                    disabled={index === 0}
                    aria-label={`Monter le point fort ${index + 1}`}
                    className="focusable rounded-lg border border-border p-2 text-night hover:bg-surface disabled:opacity-40"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPointsForts((prev) => {
                        const suivant = [...prev];
                        const apres = suivant[index + 1];
                        if (apres === undefined) return prev;
                        suivant[index + 1] = suivant[index] as string;
                        suivant[index] = apres;
                        return suivant;
                      })
                    }
                    disabled={index === pointsForts.length - 1}
                    aria-label={`Descendre le point fort ${index + 1}`}
                    className="focusable rounded-lg border border-border p-2 text-night hover:bg-surface disabled:opacity-40"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPointsForts((prev) => prev.filter((_, position) => position !== index))
                    }
                    aria-label={`Supprimer le point fort ${index + 1}`}
                    className="focusable rounded-lg border border-border p-2 text-danger hover:bg-surface"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setPointsForts((prev) => [...prev, ""])}
              className="focusable mt-2 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-night hover:bg-surface"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Ajouter un point fort
            </button>
          </div>
        </div>
      </section>

      {category ? (
        <section className="card p-5">
          <h2 className="text-sm font-semibold text-night">
            5 · Attributs exigés par « {category.name} »
          </h2>
          <p className="mt-1 text-xs text-muted">
            {(() => {
              const obligatoires = attributsAffiches.filter(
                (attribute) => attribute.mandatory,
              ).length;
              return obligatoires > 0
                ? `${obligatoires} attribut(s) obligatoire(s) selon Jumia pour cette catégorie.`
                : "Aucun attribut obligatoire signalé par Jumia pour cette catégorie.";
            })()}{" "}
            L&apos;ensemble d&apos;attributs provient de l&apos;API Vendor Center ; les champs
            affichés sont ceux que Jumia attend réellement.
          </p>

          {attributsHorsPointsForts.length > 0 ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {attributsHorsPointsForts.map((attribute) => {
                const valeur = attributeValues[attribute.name] ?? "";
                const obligatoire = attribute.mandatory;
                const exigeParApplication = !attribute.mandatory && exigeDansLaFiche(attribute);
                const listeFermee = attribute.options.length > 0;
                const aide = aideDe(attribute);
                return (
                  <label key={attribute.name} className="block text-xs font-medium text-muted">
                    {libelleDe(attribute)}
                    {obligatoire ? " (obligatoire)" : ""}
                    {exigeParApplication ? " (exigé par l’application)" : ""}
                    {listeFermee ? (
                      <select
                        value={valeur}
                        onChange={(event) =>
                          setAttributeValues((prev) => ({
                            ...prev,
                            [attribute.name]: event.target.value,
                          }))
                        }
                        className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                      >
                        <option value="">Choisir…</option>
                        {attribute.options.map((option) => (
                          <option key={option.name} value={option.name}>
                            {option.name}
                          </option>
                        ))}
                      </select>
                    ) : attribute.type === 1 ? (
                      <textarea
                        value={valeur}
                        onChange={(event) =>
                          setAttributeValues((prev) => ({
                            ...prev,
                            [attribute.name]: event.target.value,
                          }))
                        }
                        rows={3}
                        className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                      />
                    ) : (
                      <input
                        type="text"
                        value={valeur}
                        onChange={(event) =>
                          setAttributeValues((prev) => ({
                            ...prev,
                            [attribute.name]: event.target.value,
                          }))
                        }
                        className="focusable mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-night"
                      />
                    )}
                    {aide ? (
                      <span className="mt-1 block text-[11px] text-muted">{aide}</span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          ) : null}

          {propositionsAValider.length > 0 ? (
            <div className="mt-5 rounded-lg border border-warning/40 bg-warning/5 p-4">
              <p className="text-sm font-semibold text-night">Vérification humaine requise</p>
              <p className="mt-1 text-xs text-muted">
                Ces valeurs ne sont pas établies : elles ne peuvent pas être déduites d&apos;une
                photo. Corrigez-les si nécessaire, puis confirmez.
              </p>
              <ul className="mt-3 space-y-2">
                {propositionsAValider.map((proposal) => (
                  <li key={proposal.field} className="flex flex-wrap items-center gap-3">
                    <span className="text-xs text-night">
                      {proposal.label} : {proposal.value ?? "non établi"}
                    </span>
                    <label className="flex items-center gap-2 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={validees[proposal.field] === true}
                        onChange={(event) =>
                          setValidees((prev) => ({
                            ...prev,
                            [proposal.field]: event.target.checked,
                          }))
                        }
                        className="focusable h-4 w-4 rounded border-border"
                      />
                      Je confirme cette valeur
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="card p-5">
        <h2 className="text-sm font-semibold text-night">6 · Aperçu et envoi</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Boutique</dt>
            <dd className="text-night">{boutique?.name ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Catégorie</dt>
            <dd className="text-night">
              {category ? `${category.completePath} (${category.code})` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Nom · SKU</dt>
            <dd className="text-night">
              {name || "—"} · {sellerSku || "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Marque</dt>
            <dd className="text-night">
              {brandName} ({brandCode})
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Prix · stock</dt>
            <dd className="text-night">
              {price || "—"} {currency} · {stock || "0"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Variantes</dt>
            <dd className="text-night">
              {attributVariation
                ? `${variantes.length} — ${variantes
                    .map((ligne) => ligne.valeur || "—")
                    .join(", ")}`
                : "Fiche unique"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Attributs renseignés</dt>
            <dd className="text-night">
              {Object.values(attributeValues).filter((value) => value.trim() !== "").length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Points forts</dt>
            <dd className="text-night">
              {pointsForts.filter((puce) => puce.trim() !== "").length}
            </dd>
          </div>
        </dl>

        {problemes.length > 0 || problemesVariantes.length > 0 ? (
          <div className="mt-4 rounded-lg border border-danger/40 bg-danger/5 p-4">
            <p className="text-sm font-semibold text-night">Ce qui manque pour envoyer</p>
            <ul className="mt-2 space-y-1">
              {[...problemes, ...problemesVariantes].map((probleme) => (
                <li key={probleme.champ} className="text-xs text-muted">
                  <strong className="text-night">{probleme.label}</strong> — {probleme.raison}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {images.length > 0 ? (
          <div className="mt-4">
            <p className="text-xs font-medium text-muted">Aperçu des images</p>
            <ul className="mt-2 flex flex-wrap gap-2" data-testid="image-apercu-liste">
              {images.map((image, index) => (
                <li key={`${image.url}-apercu-${index}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.url}
                    alt={`Aperçu de l'image ${index + 1} du produit`}
                    className="h-24 w-24 rounded-lg border border-border bg-surface object-contain"
                  />
                  {estImagePrincipale(index) ? (
                    <p className="mt-1 text-center text-[11px] text-muted">Principale</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-4 text-xs text-muted">
            Aucune image sélectionnée : une image est requise pour la fiche.
          </p>
        )}

        <label className="mt-4 flex items-start gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={confirmation}
            onChange={(event) => setConfirmation(event.target.checked)}
            className="focusable mt-0.5 h-4 w-4 rounded border-border"
          />
          J&apos;ai vérifié les informations et l&apos;image de cette fiche.
        </label>

        <p className="mt-3 text-xs text-muted">
          La création chez Jumia est <strong>asynchrone</strong> : l&apos;envoi lance un flux qui
          est traité en arrière-plan, puis la fiche passe un contrôle qualité. Le produit ne sera
          affiché comme « publié » qu&apos;après vérification dans le catalogue Jumia.
        </p>
        <p className="mt-1 text-xs text-muted">
          {cibles.length > 0
            ? `Cette fiche sera déployée sur ${cibles.length + 1} boutique(s). Chaque boutique est traitée séparément : l'échec de l'une n'empêche pas les autres de partir.`
            : "Cette fiche sera déployée sur la boutique de référence."}
        </p>
        <button
          type="button"
          onClick={() => void previsualiser()}
          disabled={!complet || busy}
          className="focusable mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {busy
            ? "Vérification en cours…"
            : cibles.length > 0
              ? `Prévisualiser le déploiement sur ${cibles.length + 1} boutique(s)`
              : "Prévisualiser le déploiement"}
        </button>
        {!complet ? (
          <p className="mt-2 text-xs text-muted">
            Renseignez la boutique, la catégorie, le nom, le SKU, la description, le prix,
            l&apos;image principale et les attributs obligatoires, puis confirmez la fiche pour
            pouvoir envoyer.
            {problemes.length > 0
              ? ` À corriger : ${problemes.map((row) => row.label).join(", ")}.`
              : ""}
            {validationsManquantes.length > 0
              ? ` Vérifications humaines restantes : ${validationsManquantes
                  .map((row) => row.label)
                  .join(", ")}.`
              : ""}
          </p>
        ) : null}

        {/* Résultat du déploiement, boutique par boutique. */}
        {resultats.length > 0 ? (
          <div className="mt-4" data-testid="resultats-deploiement">
            <p className="text-xs font-medium text-muted">Résultat par boutique</p>
            <ul className="mt-2 space-y-2">
              {resultats.map((resultat) => (
                <li
                  key={resultat.shopId}
                  data-testid="resultat-boutique"
                  className="rounded-lg border border-border p-3"
                >
                  <p className="text-xs font-semibold text-night">{resultat.nom}</p>
                  <p
                    className={`mt-1 text-[11px] ${
                      resultat.statut === "envoyee"
                        ? "text-success"
                        : resultat.statut === "refusee"
                          ? "text-danger"
                          : "text-warning"
                    }`}
                  >
                    {resultat.statut === "envoyee"
                      ? "Demande envoyée"
                      : resultat.statut === "refusee"
                        ? "Refusée"
                        : "Incident technique"}{" "}
                    — {resultat.message}
                  </p>
                  {resultat.details.length > 0 ? (
                    <ul className="mt-1 space-y-0.5">
                      {resultat.details.map((detail) => (
                        <li key={detail} className="text-[11px] text-muted">
                          {detail}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
            {ciblesAReprendre(resultats, shopId).length > 0 ? (
              <button
                type="button"
                onClick={() => void reprendre()}
                disabled={busy}
                className="focusable mt-3 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-night hover:bg-surface disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reprendre les boutiques en échec technique
              </button>
            ) : null}
            {resultats.some((row) => row.statut === "refusee") ? (
              <p className="mt-2 text-[11px] text-muted">
                Les boutiques refusées ne sont pas reprises : leur refus porte sur la fiche
                elle-même. Corrigez-la, puis renvoyez le produit.
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Prévisualisation : ce qui sera envoyé, boutique par boutique.
          Rien n'est parti à ce stade — c'est la dernière vérification avant
          l'envoi, et le retour en arrière est possible. */}
      {etape === "previsualisation" ? (
        <section className="card p-5" data-testid="previsualisation">
          <h2 className="text-sm font-semibold text-night">Prévisualisation du déploiement</h2>
          <p className="mt-1 text-xs text-muted">
            Voici ce que chaque boutique va recevoir. Les boutiques écartées le sont avec leur motif
            : elles n&apos;empêchent pas les autres de partir.
          </p>

          <ul className="mt-3 space-y-3">
            {verifications.map((verification) => (
              <li
                key={verification.shopId}
                data-testid="apercu-boutique"
                className="rounded-lg border border-border p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-night">{verification.nom}</p>
                  <p
                    className={`text-[11px] ${
                      verification.eligible ? "text-success" : "text-danger"
                    }`}
                  >
                    {verification.eligible ? "Prête à recevoir la fiche" : "Écartée"}
                  </p>
                </div>
                <p className="mt-1 text-[11px] text-muted">{verification.message}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] sm:grid-cols-3">
                  <div>
                    <dt className="text-muted">Nom</dt>
                    <dd className="text-night">{name || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">SKU</dt>
                    <dd className="text-night">{sellerSku || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Prix</dt>
                    <dd className="text-night">
                      {verification.price || "—"} {verification.currency}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Stock</dt>
                    <dd className="text-night">{verification.stock}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Images</dt>
                    <dd className="text-night">{images.length}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Variantes</dt>
                    <dd className="text-night">{variantes.length}</dd>
                  </div>
                </dl>
                {verification.details.length > 0 ? (
                  <ul className="mt-2 space-y-0.5">
                    {verification.details.map((detail) => (
                      <li key={detail} className="text-[11px] text-muted">
                        {detail}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEtape("preparation")}
              disabled={busy}
              className="focusable inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-night hover:bg-surface disabled:opacity-60"
            >
              Retour pour modification
            </button>
            <button
              type="button"
              onClick={() => void envoyer()}
              disabled={busy || verifications.every((row) => !row.eligible)}
              className="focusable inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {busy ? "Envoi en cours…" : "Confirmer et déployer"}
            </button>
          </div>
          {verifications.every((row) => !row.eligible) ? (
            <p className="mt-2 text-[11px] text-danger">
              Aucune boutique ne peut recevoir cette fiche : corrigez ce qui est indiqué, puis
              revenez.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-night">
          <Package className="h-4 w-4" aria-hidden="true" />
          Demandes envoyées
          <span className="text-[11px] font-normal text-muted">toutes boutiques accessibles</span>
        </h2>
        {publications.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            Aucune demande envoyée sur les boutiques accessibles.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {publications.map((publication) => (
              <li key={publication.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-night">{publication.sellerSku}</p>
                    {publication.shopName ? (
                      <p className="text-[11px] text-muted">Boutique : {publication.shopName}</p>
                    ) : null}
                    <p className="text-xs text-muted">
                      {publication.statusLabel} — {publication.statusDetail}
                    </p>
                    <p className="text-xs text-muted">
                      Envoye le {new Date(publication.submittedAt).toLocaleString("fr-FR")}
                      {publication.feedId ? ` · flux ${publication.feedId}` : ""}
                      {publication.qcStatus ? ` · QC ${publication.qcStatus}` : ""}
                    </p>
                    {publication.errors.length > 0 ? (
                      <ul className="mt-1 list-disc pl-4 text-xs text-danger">
                        {publication.errors.slice(0, 5).map((message, index) => (
                          <li key={index}>{message}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => void rafraichir(publication.id, publication.shopId)}
                    disabled={busy}
                    className="focusable inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-night hover:bg-surface disabled:opacity-60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Vérifier chez Jumia
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

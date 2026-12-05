import { describe, expect, it } from "vitest";
import {
  cronAuthConfigured,
  cronTokens,
  deriveCronTokens,
  expectedCronTokens,
  isAuthorizedCronRequest,
  providedCronToken,
} from "@/lib/cron-auth";
import {
  deriveCronTokens as deriveDepuisScript,
  expectedCronTokens as expectedDepuisScript,
  formesCanoniques,
} from "../../../scripts/cron-token.mjs";

/** Une requête porteuse d'un jeton, comme le ferait une tâche planifiée. */
function requete(jeton: string | null): Request {
  return new Request("https://exemple.test/api/cron/coherence", {
    method: "POST",
    headers: jeton ? { authorization: `Bearer ${jeton}` } : {},
  });
}

describe("Authentification des routes planifiées", () => {
  describe("parité entre le serveur et le script des tâches GitHub", () => {
    // Les deux côtés doivent calculer le MÊME jeton : sinon l'automatisation
    // est rejetée alors que le secret est présent des deux côtés.
    const urls = [
      "postgresql://u:p@h.example.fr:5432/base",
      "postgresql://u:p@h.example.fr/base",
      "postgresql://u:p@h.example.fr/base?sslmode=require",
      "postgresql://u:p@h-pooler.c-7.eu-central-1.aws.neon.tech/base",
      "postgresql://u:p@h.c-7.eu-central-1.aws.neon.tech/base",
      "postgresql://u:p@h-pooler.c-7.eu-central-1.aws.neon.tech:5432/base?channel_binding=require&sslmode=require",
    ];

    for (const url of urls) {
      it(`produit le même jeton pour ${url}`, () => {
        expect(deriveCronTokens(url)).toEqual(deriveDepuisScript(url));
      });
    }

    it("aligne la liste des jetons attendus sur celle du script", () => {
      const env = { CRON_SECRET: "secret", DATABASE_URL: urls[0] };
      expect(expectedCronTokens(env)).toEqual(expectedDepuisScript(env));
    });

    it("traite l'hôte « pooler » et l'hôte direct comme la même base", () => {
      const pooler = formesCanoniques(
        "postgresql://u:p@ep-x-pooler.c-7.eu-central-1.aws.neon.tech/base",
      );
      const direct = formesCanoniques("postgresql://u:p@ep-x.c-7.eu-central-1.aws.neon.tech/base");
      expect(pooler[0]).toBe(direct[0]);
    });

    it("ignore le port implicite et la chaîne de requête", () => {
      const avecPort = formesCanoniques("postgresql://u:p@h.fr:5432/base");
      const sansPort = formesCanoniques("postgresql://u:p@h.fr/base");
      expect(avecPort[0]).toBe(sansPort[0]);
    });

    it("expose une forme qui ne dépend pas de l'hôte", () => {
      const formes = formesCanoniques("postgresql://utilisateur:motDePasse@h.fr/base");
      expect(formes).toContain("utilisateur:motDePasse@base");
    });
  });

  describe("jeton dédié", () => {
    it("accepte CRON_SECRET quand il est configuré des deux côtés", () => {
      const env = { CRON_SECRET: "un-secret" };
      expect(isAuthorizedCronRequest(requete("un-secret"), env)).toBe(true);
    });

    it("refuse un autre jeton", () => {
      const env = { CRON_SECRET: "un-secret" };
      expect(isAuthorizedCronRequest(requete("autre"), env)).toBe(false);
    });

    it("refuse une requête sans jeton", () => {
      const env = { CRON_SECRET: "un-secret" };
      expect(isAuthorizedCronRequest(requete(null), env)).toBe(false);
    });
  });

  describe("jeton dérivé de la base", () => {
    it("accepte le jeton dérivé de DATABASE_URL", () => {
      const env = { DATABASE_URL: "postgresql://u:p@h.fr/base" };
      const jeton = deriveCronTokens(env.DATABASE_URL)[0] as string;
      expect(isAuthorizedCronRequest(requete(jeton), env)).toBe(true);
    });

    it("refuse un jeton qui ne correspond pas", () => {
      const env = { DATABASE_URL: "postgresql://u:p@h.fr/base" };
      expect(isAuthorizedCronRequest(requete("jeton-invente"), env)).toBe(false);
    });
  });

  describe("schémas d'authentification acceptés", () => {
    it("lit l'en-tête Bearer, quelle que soit la casse", () => {
      const requeteBasse = new Request("https://exemple.test/api/cron/sync", {
        method: "POST",
        headers: { authorization: "bearer abc" },
      });
      expect(providedCronToken(requeteBasse)).toBe("abc");
    });

    it("refuse un jeton passé en query string", () => {
      const requeteQuery = new Request("https://exemple.test/api/cron/sync?token=un-secret", {
        method: "POST",
      });
      const env = { CRON_SECRET: "un-secret" };
      expect(isAuthorizedCronRequest(requeteQuery, env)).toBe(false);
    });
  });

  describe("configuration absente", () => {
    it("signale une absence de configuration, pas un mauvais jeton", () => {
      const env = {};
      expect(cronAuthConfigured(env)).toBe(false);
      expect(cronTokens(env)).toEqual([]);
    });

    it("considère la route configurée dès qu'un secret existe", () => {
      expect(cronAuthConfigured({ CRON_SECRET: "x" })).toBe(true);
      expect(cronAuthConfigured({ DATABASE_URL: "postgresql://u:p@h.fr/base" })).toBe(true);
    });
  });
});

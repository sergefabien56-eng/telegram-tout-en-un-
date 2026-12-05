/**
 * Types du script partagé `scripts/cron-token.mjs`.
 *
 * Le script est en JavaScript pour rester exécutable tel quel par Node dans
 * les tâches GitHub Actions, sans étape de compilation. Cette déclaration
 * permet à TypeScript (le serveur) de l'importer sans dupliquer
 * l'implémentation.
 */

export declare const ETIQUETTE_JETON: string;

export declare function normaliserHote(hostname: string): string;

export declare function formesCanoniques(databaseUrl: string): string[];

export declare function deriveCronTokens(databaseUrl: string): string[];

export declare function jetonsDisponibles(env?: Record<string, string | undefined>): string[];

export declare function expectedCronTokens(env?: Record<string, string | undefined>): string[];

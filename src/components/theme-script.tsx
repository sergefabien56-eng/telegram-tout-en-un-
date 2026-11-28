/**
 * Script inline exécuté **avant la première peinture**.
 *
 * Il applique le thème du document en une seule fois, sans « flash » :
 *
 * - la préférence du compte (`users.theme`) fait **toujours** foi ;
 * - à défaut, la copie locale du navigateur n'est reprise que si elle est
 *   « libre » ou si son propriétaire (`teu-theme-owner`) est bien le compte
 *   courant : sur un navigateur partagé, le thème de l'un n'hérite jamais
 *   à l'autre ;
 * - à défaut, le rendu serveur (cookie `teu_theme`) est conservé tel quel.
 *
 * L'ancien choix « système » n'existe plus : il est converti en thème
 * explicite, selon la préférence du système, pour ne pas changer
 * l'apparence de ceux qui l'utilisaient.
 *
 * Le script reste volontairement minimal : il est dupliqué dans
 * `src/lib/theme.ts` (mêmes clés, même règle).
 */
import { isThemeName, type ThemeName } from "@/lib/theme";

/**
 * Construit le script en injectant la préférence du compte et son
 * identifiant. Les valeurs sont strictement filtrées : un identifiant de
 * compte ne peut contenir que des caractères sûrs.
 */
function buildScript(accountTheme: ThemeName | null, owner: string): string {
  const theme = accountTheme && isThemeName(accountTheme) ? accountTheme : "null";
  const proprietaire = owner.replace(/[^A-Za-z0-9_-]/g, "");
  return `(function(){try{
var K="teu-theme";
var O="teu-theme-owner";
var ACCOUNT=${theme};
var OWNER="${proprietaire}";
function sombreSysteme(){try{return window.matchMedia("(prefers-color-scheme: dark)").matches;}catch(e){return false;}}
function normaliser(v){if(v==="night"||v==="light"||v==="dark"){return v;}if(v==="system"){return sombreSysteme()?"dark":"light";}return null;}
var stocke=null;var proprio="";
try{stocke=localStorage.getItem(K);proprio=localStorage.getItem(O)||"";}catch(e){}
var t=null;
if(ACCOUNT){
  // La préférence du compte fait foi.
  t=ACCOUNT;
}else if(stocke&&(proprio===""||proprio===OWNER)){
  // Copie locale reprise uniquement si elle appartient à ce compte.
  t=normaliser(stocke);
}
if(t){
  var r=document.documentElement;
  r.setAttribute("data-theme",t);
  if(t==="dark"||t==="night"){r.classList.add("dark");}else{r.classList.remove("dark");}
  try{localStorage.setItem(K,t);if(ACCOUNT&&OWNER){localStorage.setItem(O,OWNER);}}catch(e){}
}
}catch(e){}})();`;
}

/**
 * @param accountTheme Préférence enregistrée sur le compte (`null` = aucun
 *   choix, la copie locale ou le cookie décident).
 * @param owner Identifiant du compte connecté ("" = visiteur anonyme).
 */
export function ThemeScript({
  accountTheme = null,
  owner = "",
}: {
  accountTheme?: ThemeName | null;
  owner?: string;
}) {
  return (
    <script
      id="teu-theme-script"
      dangerouslySetInnerHTML={{ __html: buildScript(accountTheme, owner) }}
    />
  );
}

/**
 * =============================================================================
 * PubliLoc — Tests Unitaires : Menu Mobile Gestionnaire & Déduplication des Thèmes
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Couverture :
 * 1. AdminSidebar & AdminLayout :
 *    - Masquage de l'empilement mobile et tiroir escamotable (drawer) sous le seuil md
 *    - Bouton d'ouverture accessible au clavier avec aria-label et aria-expanded
 *    - Bouton de fermeture accessible et fermeture au clic sur le backdrop
 *    - Fermeture automatique sur navigation / changement d'URL
 *    - Piégeage du focus (focus trap) et touche Escape dans le tiroir
 *    - Non-régression du mode replié/étendu (isCollapsed) sur bureau (>= md)
 * 2. Déduplication de la gestion des thèmes :
 *    - Retrait effectif du composant interactif ThemeSwitcher de app/admin/page.tsx
 *    - Présence du résumé en lecture seule du thème actif avec palette et typographie
 *    - Présence du bouton/lien direct vers app/admin/themes pour la gestion complète
 *    - Préservation de la gestion exhaustive sur app/admin/themes/page.tsx
 * =============================================================================
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

describe('AdminSidebar & AdminLayout — Navigation Mobile et Tiroir Escamotable', () => {
  const sidebarPath = path.join(process.cwd(), 'src/ui/layout/AdminSidebar.tsx');
  const layoutPath = path.join(process.cwd(), 'src/ui/layout/AdminLayout.tsx');

  it('AdminSidebar.tsx : définit les props mobileOpen et onMobileClose', () => {
    const content = fs.readFileSync(sidebarPath, 'utf8');

    assert.ok(
      content.includes('export interface AdminSidebarProps'),
      'AdminSidebar doit exporter l’interface AdminSidebarProps'
    );
    assert.ok(
      content.includes('mobileOpen?: boolean;'),
      'AdminSidebarProps doit comporter la prop optionnelle mobileOpen'
    );
    assert.ok(
      content.includes('onMobileClose?: () => void;'),
      'AdminSidebarProps doit comporter la prop optionnelle onMobileClose'
    );
  });

  it('AdminSidebar.tsx : masque la barre latérale sur mobile et préserve le mode bureau (isCollapsed)', () => {
    const content = fs.readFileSync(sidebarPath, 'utf8');

    // Vérifie que l'aside bureau est masqué sous md via 'hidden md:flex'
    assert.ok(
      content.includes('hidden md:flex'),
      'La barre latérale de bureau doit être masquée sur mobile (< md) via "hidden md:flex"'
    );

    // Vérifie la non-régression du mode réduit/étendu (isCollapsed)
    assert.ok(
      content.includes('isCollapsed ? \'w-18\' : \'w-64\''),
      'Le mode bureau doit continuer d’alterner entre w-18 et w-64'
    );
    assert.ok(
      content.includes('setIsCollapsed(!isCollapsed)'),
      'Le bouton de bascule isCollapsed doit être conservé'
    );
    assert.ok(
      content.includes('ChevronLeft') && content.includes('ChevronRight'),
      'Les icônes ChevronLeft et ChevronRight doivent être présentes pour le bureau'
    );
  });

  it('AdminSidebar.tsx : implémente le tiroir escamotable mobile avec backdrop et accessibilité', () => {
    const content = fs.readFileSync(sidebarPath, 'utf8');

    // Vérifie la présence du conteneur mobile tiroir
    assert.ok(
      content.includes('{mobileOpen && ('),
      'Le tiroir mobile ne doit être rendu que lorsque mobileOpen est vrai'
    );
    assert.ok(
      content.includes('md:hidden fixed inset-0 z-50 flex'),
      'Le conteneur mobile doit être en superposition fixe (fixed inset-0 z-50)'
    );

    // Vérifie le backdrop avec gestionnaire de clic
    assert.ok(
      content.includes('id="admin-sidebar-mobile-backdrop"'),
      'Le backdrop semi-transparent doit exister'
    );
    assert.ok(
      content.includes('onClick={() => onMobileClose?.()}'),
      'Le clic sur le backdrop ou sur un lien doit appeler onMobileClose'
    );

    // Vérifie la sémantique d’accessibilité du tiroir
    assert.ok(
      content.includes('role="dialog"'),
      'Le tiroir mobile doit avoir role="dialog"'
    );
    assert.ok(
      content.includes('aria-modal="true"'),
      'Le tiroir mobile doit avoir aria-modal="true"'
    );
    assert.ok(
      content.includes('aria-label="Menu de navigation de gestion"'),
      'Le tiroir mobile doit avoir un aria-label explicite'
    );

    // Vérifie le bouton de fermeture accessible
    assert.ok(
      content.includes('id="btn-close-admin-mobile-drawer"'),
      'Le bouton de fermeture du tiroir mobile doit exister'
    );
    assert.ok(
      content.includes('aria-label="Fermer le menu de navigation"'),
      'Le bouton de fermeture doit porter un aria-label explicite'
    );
  });

  it('AdminSidebar.tsx : gère la fermeture sur navigation, la touche Escape et le piège de focus', () => {
    const content = fs.readFileSync(sidebarPath, 'utf8');

    // Fermeture automatique sur changement d’URL (navigation)
    assert.ok(
      (content.includes('onMobileCloseRef.current?.();') || content.includes('onMobileClose?.();')) &&
        content.includes('[pathname]'),
      'Le tiroir mobile doit se refermer automatiquement lors d’un changement de pathname'
    );

    // Fermeture sur la touche Escape
    assert.ok(
      content.includes('e.key === \'Escape\''),
      'Le tiroir mobile doit écouter la touche Escape pour se refermer'
    );

    // Piégeage du focus (Focus Trap)
    assert.ok(
      content.includes('e.key === \'Tab\''),
      'Le tiroir mobile doit gérer la touche Tab pour piéger le focus'
    );
    assert.ok(
      content.includes('document.body.style.overflow = \'hidden\''),
      'Le scroll d’arrière-plan doit être verrouillé lorsque le tiroir mobile est ouvert'
    );
  });

  it('AdminLayout.tsx : intègre le bouton d’ouverture mobile accessible avec aria-expanded', () => {
    const content = fs.readFileSync(layoutPath, 'utf8');

    // Vérifie la présence de l'état isMobileNavOpen
    assert.ok(
      content.includes('const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);'),
      'AdminLayout doit gérer l’état d’ouverture du tiroir mobile'
    );

    // Vérifie le bouton d'ouverture dans la barre contextuelle mobile
    assert.ok(
      content.includes('id="btn-open-admin-mobile-drawer"'),
      'Le bouton d’ouverture du tiroir mobile doit exister'
    );
    assert.ok(
      content.includes('aria-label="Ouvrir le menu de navigation de gestion"'),
      'Le bouton d’ouverture doit comporter un aria-label explicite'
    );
    assert.ok(
      content.includes('aria-expanded={isMobileNavOpen}'),
      'Le bouton d’ouverture doit porter l’attribut aria-expanded reflétant l’état'
    );
    assert.ok(
      content.includes('aria-controls="admin-sidebar-drawer"'),
      'Le bouton d’ouverture doit cibler le tiroir via aria-controls'
    );

    // Vérifie le passage des props à AdminSidebar
    assert.ok(
      content.includes('mobileOpen={isMobileNavOpen}'),
      'AdminLayout doit transmettre mobileOpen à AdminSidebar'
    );
    assert.ok(
      content.includes('onMobileClose={() => setIsMobileNavOpen(false)}'),
      'AdminLayout doit transmettre le callback onMobileClose à AdminSidebar'
    );
  });
});

describe('Déduplication des Thèmes — app/admin/page.tsx', () => {
  const adminPagePath = path.join(process.cwd(), 'app/admin/page.tsx');
  const themesPagePath = path.join(process.cwd(), 'app/admin/themes/page.tsx');

  it('app/admin/page.tsx : ThemeSwitcher interactif retiré et aucune importation résiduelle', () => {
    const content = fs.readFileSync(adminPagePath, 'utf8');

    // Vérifie l'absence d'importation de ThemeSwitcher
    assert.ok(
      !content.includes('import { ThemeSwitcher }'),
      'ThemeSwitcher ne doit plus être importé dans app/admin/page.tsx'
    );

    // Vérifie l'absence du composant <ThemeSwitcher />
    assert.ok(
      !content.includes('<ThemeSwitcher'),
      '<ThemeSwitcher /> ne doit plus être rendu dans app/admin/page.tsx'
    );
  });

  it('app/admin/page.tsx : affiche le résumé en lecture seule du thème actif', () => {
    const content = fs.readFileSync(adminPagePath, 'utf8');

    // Vérifie la carte de résumé en lecture seule
    assert.ok(
      content.includes('id="card-admin-active-theme-summary"'),
      'La carte de résumé du thème actif doit être présente'
    );
    assert.ok(
      content.includes('Identité Visuelle &amp; Thème Actif') ||
        content.includes('Identité Visuelle & Thème Actif'),
      'Le titre de la section doit indiquer le résumé de l’identité visuelle'
    );

    // Vérifie l'affichage des informations du thème en lecture seule
    assert.ok(
      content.includes('{currentTheme.name}'),
      'Le nom du thème actif doit être affiché'
    );
    assert.ok(
      content.includes('{communeForm.nomCommune || commune.nomCommune}'),
      'La collectivité associée doit être affichée dynamiquement depuis la configuration communale'
    );
    assert.ok(
      content.includes('{currentTheme.typography.headingFont}'),
      'La typographie doit être affichée en résumé'
    );

    // Vérifie le nuancier de couleurs en lecture seule
    assert.ok(
      content.includes('currentTheme.variables[\'--theme-primary\']'),
      'La pastille de couleur primaire doit être affichée'
    );
    assert.ok(
      content.includes('currentTheme.variables[\'--theme-secondary\']'),
      'La pastille de couleur secondaire doit être affichée'
    );
    assert.ok(
      content.includes('currentTheme.variables[\'--theme-accent\']'),
      'La pastille de couleur accent doit être affichée'
    );
  });

  it('app/admin/page.tsx : redirige vers /admin/themes pour toute modification', () => {
    const content = fs.readFileSync(adminPagePath, 'utf8');

    // Vérifie le bouton de redirection explicite
    assert.ok(
      content.includes('id="btn-manage-themes-redirect"'),
      'Le bouton de redirection vers la galerie des thèmes doit exister'
    );
    assert.ok(
      content.includes('href="/admin/themes"'),
      'Le lien doit pointer vers /admin/themes'
    );
    assert.ok(
      content.includes('16 disponibles'),
      'Le libellé doit informer l’administrateur de l’étendue des 16 thèmes'
    );
  });

  it('app/admin/themes/page.tsx : conserve la gestion exhaustive et l’activation des 16 thèmes', () => {
    assert.ok(
      fs.existsSync(themesPagePath),
      'La page dédiée app/admin/themes/page.tsx doit exister'
    );
    const content = fs.readFileSync(themesPagePath, 'utf8');

    // Vérifie que l'activation de thème est bien présente sur la page dédiée
    assert.ok(
      content.includes('handleActivateTheme') || content.includes('persistTheme'),
      'La page dédiée /admin/themes doit gérer l’activation effective des thèmes'
    );
    assert.ok(
      content.includes('16'),
      'La page dédiée /admin/themes doit couvrir l’ensemble des thèmes'
    );
  });
});

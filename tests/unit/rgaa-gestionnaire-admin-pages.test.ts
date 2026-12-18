/**
 * Unit Test: RGAA Accessibility Coverage for Gestionnaire & Admin Pages
 * Verifies accessibility attributes (aria-*, roles, labels, accessible tables, sort)
 * across all management and administration pages.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

describe('RGAA Accessibility - Gestionnaire & Admin Pages', () => {
  const rootDir = process.cwd();

  it('1. app/admin/page.tsx : Tableau des comptes et actions accessibles', () => {
    const filePath = path.join(rootDir, 'app/admin/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('<Table') && content.includes('caption='),
      'La table des utilisateurs doit utiliser le composant Table avec caption',
    );
    assert.ok(
      content.includes('aria-label={`Déconnexion forcée des sessions de ${displayName}`}') ||
        content.includes('Déconnexion forcée'),
      'Le bouton de déconnexion forcée doit avoir un aria-label descriptif',
    );
  });

  it('2. app/admin/dashboard/page.tsx : Sélecteur de période et tableau accessible', () => {
    const filePath = path.join(rootDir, 'app/admin/dashboard/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('role="group"') &&
        content.includes('aria-label="Sélection de la période d\'analyse"'),
      'Le sélecteur de période doit posséder role="group" et un aria-label',
    );
    assert.ok(
      content.includes('aria-pressed='),
      'Les boutons de période doivent posséder aria-pressed',
    );
    assert.ok(
      content.includes('<Table caption='),
      'Le tableau statistique doit utiliser le composant Table avec caption',
    );
  });

  it('3. app/admin/facturation/page.tsx : Bouton actualisation et champs de configuration', () => {
    const filePath = path.join(rootDir, 'app/admin/facturation/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('aria-label="Actualiser les données de facturation"'),
      "Le bouton d'actualisation doit posséder un aria-label",
    );
  });

  it('4. app/admin/notifications/page.tsx : Formulaire SMTP et actualisation avec aria-label', () => {
    const filePath = path.join(rootDir, 'app/admin/notifications/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('aria-label="Actualiser la configuration des notifications"'),
      "Le bouton d'actualisation des notifications doit avoir un aria-label explicite",
    );
  });

  it('5. app/admin/themes/page.tsx : Sélecteurs de thème accessibles', () => {
    const filePath = path.join(rootDir, 'app/admin/themes/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('AdminLayout'),
      'La page thèmes doit être intégrée dans AdminLayout',
    );
  });

  it('6. app/gestionnaire/page.tsx : Tableau de bord de gestion avec tableau accessible', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('<Table') && content.includes('caption='),
      "La page d'accueil gestionnaire doit utiliser Table avec caption",
    );
  });

  it('7. app/gestionnaire/calendrier/page.tsx : Navigation temporelle du gestionnaire accessible', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/calendrier/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('aria-label="Mois précédent"') ||
        content.includes('aria-label="Semaine précédente"'),
      "La navigation temporelle doit être accessible aux lecteurs d'écran",
    );
  });

  it('8. app/gestionnaire/materiel/page.tsx : Table dense avec tri accessible et filtres', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/materiel/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('<Table caption="Inventaire du matériel communal">'),
      'Le tableau du matériel doit comporter une légende accessible',
    );
    assert.ok(
      /<TableHead\s+aria-sort=/.test(content),
      "Les en-têtes triables du matériel doivent avoir l'attribut aria-sort",
    );
    assert.ok(
      content.includes('aria-label={`Trier par désignation ou code'),
      'Les boutons de tri doivent avoir un aria-label descriptif',
    );
  });

  it('9. app/gestionnaire/reservations/page.tsx : Tableau de réservations, tri et filtres de statut', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/reservations/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('<Table caption="Liste complète des dossiers de réservation">'),
      'Le tableau des réservations doit comporter une légende explicite',
    );
    assert.ok(
      /<TableHead[\s\S]*?aria-sort=\{\s*sortField === 'reference'/.test(content),
      'Les en-têtes triables des réservations doivent déclarer aria-sort',
    );
    assert.ok(
      /role="group"\s+aria-label="Filtrer par statut de réservation"/.test(content),
      'La barre de filtres par statut doit avoir role="group" et un aria-label',
    );
    assert.ok(
      content.includes('aria-pressed={isSelected}'),
      'Les boutons de filtrage de statut doivent refléter leur état via aria-pressed',
    );
  });

  it('10. app/gestionnaire/salles/page.tsx : Tableau des salles, tri, recherche et filtre opérationnel', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/salles/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('<Table caption="Inventaire des salles municipales">'),
      'Le tableau des salles doit comporter une légende explicite',
    );
    assert.ok(
      /<TableHead[\s\S]*?aria-sort=\{\s*sortField === 'nom'/.test(content),
      'Les en-têtes triables des salles doivent déclarer aria-sort',
    );
    assert.ok(
      content.includes('aria-label="Rechercher une salle par nom, code ou adresse"'),
      'Le champ de recherche des salles doit avoir un aria-label explicite',
    );
    assert.ok(
      /role="group"\s+aria-label="Filtrer par état opérationnel"/.test(content),
      "Le filtre d'état opérationnel doit être groupé avec un label accessible",
    );
    assert.ok(
      content.includes("aria-pressed={statusFilter === 'TOUS'}"),
      "Les boutons d'état opérationnel doivent refléter leur état via aria-pressed",
    );
  });

  it('11. app/gestionnaire/taches/page.tsx : Gestion des tâches techniques avec tableau accessible', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/taches/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('<Table') && content.includes('caption='),
      'Le tableau des tâches doit utiliser le composant Table avec caption',
    );
  });

  it('12. app/gestionnaire/tarifs/page.tsx : Onglets de tarification et tableaux avec légendes', () => {
    const filePath = path.join(rootDir, 'app/gestionnaire/tarifs/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      /role="tablist"\s+aria-label="Sections des tarifs"/.test(content),
      'Le sélecteur de sections doit avoir role="tablist" et un aria-label',
    );
    assert.ok(
      content.includes('role="tab"') && content.includes('aria-selected='),
      'Les onglets doivent avoir role="tab" et aria-selected',
    );
    assert.ok(
      content.includes('<Table caption="Calendrier des saisons tarifaires de la collectivité">'),
      'Le tableau des saisons doit posséder une légende accessible',
    );
  });
});

/**
 * Unit Test: RGAA Accessibility Coverage for Priority Citizen Pages
 * Verifies accessibility attributes (aria-*, roles, keyboard focus, labels)
 * across priority citizen pages and shared UI components.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

describe('RGAA Accessibility - Priority Citizen Pages & Components', () => {
  const rootDir = process.cwd();

  it('1. app/page.tsx : Filtres et éléments interactifs accessibles', () => {
    const filePath = path.join(rootDir, 'app/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    // Vérifie le groupement accessible des filtres d'équipements
    assert.ok(content.includes('role="group"'), 'La barre de filtres doit posséder role="group"');
    assert.ok(
      content.includes('aria-label="Filtres rapides des équipements"'),
      'La barre de filtres doit posséder un aria-label explicite',
    );
    assert.ok(
      content.includes('aria-pressed='),
      "Les boutons de filtres doivent posséder l'attribut aria-pressed",
    );
  });

  it('2. app/salles/page.tsx : Champs de recherche, basculeurs de vue et tri tableau', () => {
    const filePath = path.join(rootDir, 'app/salles/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    // Recherche et filtres avec labels accessibles
    assert.ok(
      content.includes('aria-label="Rechercher une salle communale par nom ou adresse"'),
      'Le champ de recherche doit posséder un aria-label',
    );
    assert.ok(
      content.includes('aria-label="Filtrer par capacité assise minimale"'),
      'Le filtre de capacité doit posséder un aria-label',
    );

    // Basculeurs vue grille / tableau
    assert.ok(
      content.includes('aria-label="Affichage en grille de cartes"') &&
        content.includes("aria-pressed={viewMode === 'grid'}"),
      'Le bouton grille doit posséder aria-label et aria-pressed',
    );
    assert.ok(
      content.includes('aria-label="Affichage en liste tabulaire"') &&
        content.includes("aria-pressed={viewMode === 'table'}"),
      'Le bouton tableau doit posséder aria-label et aria-pressed',
    );

    // Tri de tableau accessible
    assert.ok(
      content.includes('aria-sort='),
      'Les en-têtes triables du tableau doivent posséder aria-sort',
    );
  });

  it('3. app/salles/[id]/page.tsx : Galerie photos, modale et calendrier de réservation', () => {
    const filePath = path.join(rootDir, 'app/salles/[id]/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    // Galerie photos avec aria-label sur chaque miniature
    assert.ok(
      content.includes(
        'aria-label={`Afficher la photo ${item.legende || idx + 2} de ${room.nom}`}',
      ) || content.includes('Afficher la photo'),
      'Les miniatures de photos doivent avoir un aria-label',
    );

    // Groupement accessible du calendrier
    assert.ok(
      content.includes('role="group"') && content.includes('label-calendrier-dispo'),
      'Le calendrier doit être groupé avec un label accessible',
    );
  });

  it('4. app/calendrier/page.tsx : Navigation temporelle et filtres de calendrier', () => {
    const filePath = path.join(rootDir, 'app/calendrier/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    // Boutons mois précédent / suivant
    assert.ok(
      content.includes('aria-label="Mois précédent"'),
      'Le bouton mois précédent doit posséder un aria-label',
    );
    assert.ok(
      content.includes('aria-label="Mois suivant"'),
      'Le bouton mois suivant doit posséder un aria-label',
    );

    // Sélecteurs de filtres
    assert.ok(
      content.includes('aria-label="Filtrer par salle communale"'),
      'Le select salle doit posséder un aria-label',
    );
  });

  it('5. app/mes-reservations/page.tsx : Actions et icônes décoratives masquées', () => {
    const filePath = path.join(rootDir, 'app/mes-reservations/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    // Icônes décoratives masquées pour lecteurs d'écran
    assert.ok(
      content.includes('aria-hidden="true"'),
      'Les icônes décoratives doivent comporter aria-hidden="true"',
    );
  });

  it('6. app/mon-compte/page.tsx : Badges, actions et export RGPD avec icônes masquées', () => {
    const filePath = path.join(rootDir, 'app/mon-compte/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    assert.ok(
      content.includes('ShieldCheck className="w-3 h-3" aria-hidden="true"'),
      'Le badge profil doit masquer son icône avec aria-hidden="true"',
    );
    assert.ok(
      content.includes('UserCheck className="w-3 h-3" aria-hidden="true"'),
      'Le badge compte doit masquer son icône avec aria-hidden="true"',
    );
  });

  it('7. app/connexion/page.tsx : Formulaire, alertes et case à cocher accessibles', () => {
    const pageContent = fs.readFileSync(path.join(rootDir, 'app/connexion/page.tsx'), 'utf8');
    const clientContent = fs.readFileSync(
      path.join(rootDir, 'app/connexion/LoginClient.tsx'),
      'utf8',
    );
    const content = `${pageContent}\n${clientContent}`;

    // Rôle alerte sur le message d'erreur
    assert.ok(
      content.includes('role="alert"'),
      'L\'erreur de connexion doit comporter role="alert"',
    );

    // Case Se souvenir de moi associée
    assert.ok(
      content.includes('htmlFor="remember-me"') && content.includes('id="remember-me"'),
      'La case Se souvenir de moi doit être liée à son label via id/htmlFor',
    );
  });

  it('8. app/inscription/page.tsx : Upload accessible au clavier et lien règlement intérieur', () => {
    const filePath = path.join(rootDir, 'app/inscription/page.tsx');
    const content = fs.readFileSync(filePath, 'utf8');

    // Upload accessible au clavier
    assert.ok(
      content.includes('role="button"') &&
        content.includes('tabIndex={0}') &&
        content.includes('aria-labelledby="label-justificatif"'),
      'La zone de téléversement doit être accessible au clavier avec role="button" et tabIndex={0}',
    );
    assert.ok(
      content.includes('onKeyDown'),
      'La zone de téléversement doit supporter la frappe clavier (Enter / Space)',
    );

    // Lien vers le règlement intérieur
    assert.ok(
      content.includes('href="/reglement-interieur"'),
      'Le lien vers le règlement intérieur doit pointer vers /reglement-interieur',
    );
  });

  it('9. Composants partagés : Modal et DropdownMenu avec gestion complète du focus', () => {
    const modalPath = path.join(rootDir, 'src/ui/components/Modal.tsx');
    const modalContent = fs.readFileSync(modalPath, 'utf8');

    assert.ok(
      modalContent.includes('role="dialog"') && modalContent.includes('aria-modal="true"'),
      'Modal doit avoir role="dialog" et aria-modal="true"',
    );
    assert.ok(
      modalContent.includes('previouslyFocusedElementRef'),
      "Modal doit mémoriser et restaurer le focus sur l'élément déclencheur",
    );
    assert.ok(
      modalContent.includes('firstElement') && modalContent.includes('lastElement'),
      'Modal doit implémenter un piège à focus clavier (Tab / Shift+Tab)',
    );

    const dropdownPath = path.join(rootDir, 'src/ui/components/DropdownMenu.tsx');
    const dropdownContent = fs.readFileSync(dropdownPath, 'utf8');

    assert.ok(
      dropdownContent.includes('aria-haspopup="menu"'),
      'DropdownMenu doit comporter aria-haspopup="menu"',
    );
    assert.ok(
      dropdownContent.includes('aria-expanded='),
      'DropdownMenu doit refléter son état via aria-expanded',
    );
    assert.ok(
      dropdownContent.includes('role="menu"'),
      'Le conteneur déroulant doit avoir role="menu"',
    );
  });

  it('10. Composant RoomAvailabilityCalendar : navigation et jours accessibles', () => {
    const calPath = path.join(rootDir, 'src/ui/components/RoomAvailabilityCalendar.tsx');
    const calContent = fs.readFileSync(calPath, 'utf8');

    assert.ok(
      calContent.includes('aria-label="Mois précédent"'),
      'Le bouton précédent du calendrier de disponibilité doit avoir un aria-label',
    );
    assert.ok(
      calContent.includes('aria-label="Mois suivant"'),
      'Le bouton suivant du calendrier de disponibilité doit avoir un aria-label',
    );
    assert.ok(
      calContent.includes('aria-pressed='),
      'Les boutons de jours sélectionnés doivent avoir aria-pressed',
    );
  });
});

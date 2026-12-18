/**
 * =============================================================================
 * PubliLoc — Utilitaires de formatage frontend
 *
 * Fonctions de formatage des types de profils, natures d'événements et montants
 * monétaires en centimes d'euros.
 * =============================================================================
 */

export type UserProfileType =
  | 'PARTICULIER_RESIDENT'
  | 'PARTICULIER_EXTERIEUR'
  | 'ASSOCIATION_COMMUNALE'
  | 'ASSOCIATION_EXTERIEURE'
  | 'ENTREPRISE';

export type ReservationNature =
  'MARIAGE' | 'ANNIVERSAIRE' | 'SPECTACLE' | 'REUNION' | 'CONGRES' | 'FESTIVITE' | 'AUTRE';

/**
 * Libellé lisible pour un type de profil usager
 */
export function formatProfileType(type: UserProfileType | string): string {
  switch (type) {
    case 'PARTICULIER_RESIDENT':
      return 'Particulier résident';
    case 'PARTICULIER_EXTERIEUR':
      return 'Particulier extérieur';
    case 'ASSOCIATION_COMMUNALE':
      return 'Association communale';
    case 'ASSOCIATION_EXTERIEURE':
      return 'Association extérieure';
    case 'ENTREPRISE':
      return 'Entreprise';
    default:
      return type || 'Non spécifié';
  }
}

/**
 * Libellé lisible pour la nature d'événement
 */
export function formatEventNature(nature: ReservationNature | string): string {
  switch (nature) {
    case 'MARIAGE':
      return 'Mariage / Fête familiale';
    case 'ANNIVERSAIRE':
      return 'Anniversaire / Célébration';
    case 'SPECTACLE':
      return 'Spectacle / Concert';
    case 'REUNION':
      return 'Réunion publique / Assemblée';
    case 'CONGRES':
      return 'Congrès / Séminaire';
    case 'FESTIVITE':
      return 'Festivité communale';
    case 'AUTRE':
      return 'Autre événement';
    default:
      return nature || 'Autre événement';
  }
}

/**
 * Convertit un montant en centimes d'euro en chaîne formatée (ex: 28000 -> "280,00 €")
 */
export function formatCentimesToEuros(centimes: number): string {
  if (centimes === 0) return '0,00 €';
  return (
    (centimes / 100).toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' €'
  );
}

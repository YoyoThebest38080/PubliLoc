/**
 * =============================================================================
 * PubliLoc — Utilitaires de calcul pour le calendrier public
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité :
 * - Calculs de dates purs et génériques (sans comparaison de chaînes littérales)
 * - Alignement de grille sur semaine européenne (Lundi = premier jour de semaine)
 * - Navigation mois précédent / mois suivant pérenne (y compris changement d'année)
 * - Plage de dates ISO-8601 pour l'API de réservations
 * =============================================================================
 */

/**
 * Borne minimale de navigation autorisée dans le calendrier communal
 * (Janvier 2024, correspondant au déploiement initial de la plateforme)
 */
export const CALENDAR_MIN_DATE = new Date(2024, 0, 1);

/**
 * Borne maximale de navigation autorisée dans le calendrier communal
 * (Décembre 2035, offrant un horizon de planification pluriannuelle amplement suffisant)
 */
export const CALENDAR_MAX_DATE = new Date(2035, 11, 31);

/**
 * Retourne le nombre exact de jours dans un mois donné.
 * @param year Année complète (ex: 2026)
 * @param monthIndex Mois indexé de 0 (janvier) à 11 (décembre)
 */
export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Calcule le nombre de cases vides nécessaires au début de la grille
 * pour aligner le premier jour du mois sur une semaine commençant le Lundi.
 *
 * Lundi -> 0 case vide
 * Mardi -> 1 case vide
 * Mercredi -> 2 cases vides
 * Jeudi -> 3 cases vides
 * Vendredi -> 4 cases vides
 * Samedi -> 5 cases vides
 * Dimanche -> 6 cases vides
 *
 * @param year Année
 * @param monthIndex Mois (0-11)
 */
export function getMonthStartOffset(year: number, monthIndex: number): number {
  const firstDay = new Date(year, monthIndex, 1);
  const dayOfWeek = firstDay.getDay(); // 0 = Dimanche, 1 = Lundi, ..., 6 = Samedi
  return (dayOfWeek + 6) % 7;
}

/**
 * Retourne la liste des jours du mois précédent nécessaires pour remplir
 * la première ligne de la grille calendaire avant le premier jour du mois courant.
 *
 * @param year Année du mois affiché
 * @param monthIndex Mois du mois affiché (0-11)
 */
export function getPreviousMonthPaddedDays(year: number, monthIndex: number): number[] {
  const offset = getMonthStartOffset(year, monthIndex);
  if (offset === 0) return [];

  // Nombre de jours du mois précédent
  const prevMonthLastDay = new Date(year, monthIndex, 0).getDate();
  const days: number[] = [];
  for (let i = offset - 1; i >= 0; i--) {
    days.push(prevMonthLastDay - i);
  }
  return days;
}

/**
 * Vérifie si un jour donné du mois correspond à un week-end (Samedi ou Dimanche).
 *
 * @param year Année
 * @param monthIndex Mois (0-11)
 * @param day Jour du mois (1-31)
 */
export function isWeekendDay(year: number, monthIndex: number, day: number): boolean {
  const dayOfWeek = new Date(year, monthIndex, day).getDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
}

/**
 * Calcule la date du mois suivant ou précédent en gérant le changement d'année.
 *
 * @param currentDate Date courante (positionnée au 1er jour du mois)
 * @param direction 'prev' | 'next'
 */
export function navigateMonth(currentDate: Date, direction: 'prev' | 'next'): Date {
  const delta = direction === 'next' ? 1 : -1;
  return new Date(currentDate.getFullYear(), currentDate.getMonth() + delta, 1);
}

/**
 * Vérifie si la navigation vers le mois précédent est autorisée par rapport aux bornes.
 */
export function canNavigatePrev(currentDate: Date, minDate: Date = CALENDAR_MIN_DATE): boolean {
  const prevMonthDate = navigateMonth(currentDate, 'prev');
  return (
    prevMonthDate.getTime() >= new Date(minDate.getFullYear(), minDate.getMonth(), 1).getTime()
  );
}

/**
 * Vérifie si la navigation vers le mois suivant est autorisée par rapport aux bornes.
 */
export function canNavigateNext(currentDate: Date, maxDate: Date = CALENDAR_MAX_DATE): boolean {
  const nextMonthDate = navigateMonth(currentDate, 'next');
  return (
    nextMonthDate.getTime() <= new Date(maxDate.getFullYear(), maxDate.getMonth(), 1).getTime()
  );
}

/**
 * Formate le libellé de l'en-tête de mois avec la première lettre en majuscule.
 * Ex: "Septembre 2026", "Janvier 2027"
 */
export function formatMonthHeader(date: Date): string {
  const raw = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
  }).format(date);

  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Retourne les bornes ISO et le préfixe pour le chargement des réservations via l'API.
 */
export function getMonthApiDateRange(date: Date): {
  year: number;
  monthIndex: number;
  monthPrefix: string;
  dateDebut: string;
  dateFin: string;
  daysInMonth: number;
} {
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const daysInMonth = getDaysInMonth(year, monthIndex);
  const monthNumberStr = String(monthIndex + 1).padStart(2, '0');
  const monthPrefix = `${year}-${monthNumberStr}`;
  const lastDayStr = String(daysInMonth).padStart(2, '0');

  const dateDebut = `${monthPrefix}-01T00:00:00.000Z`;
  const dateFin = `${monthPrefix}-${lastDayStr}T23:59:59.999Z`;

  return {
    year,
    monthIndex,
    monthPrefix,
    dateDebut,
    dateFin,
    daysInMonth,
  };
}

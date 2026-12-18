/**
 * =============================================================================
 * PubliLoc — Module Réservations (Service Métier)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité Métier :
 * - Contrôle d'exhaustivité du profil usager (user_profiles)
 * - Résolution tarifaire automatique via le module tariffs (ne duplique aucune logique)
 * - Calcul certifié des montants HT, TTC et Cautions en centimes entiers
 * - Statut initial obligatoire : EN_ATTENTE_INSTRUCTION
 * - Cloisonnement strict des accès par profil (CITOYEN vs GESTIONNAIRE/ADMINISTRATEUR)
 * =============================================================================
 */

import {
  CreateReservationInput,
  IReservationsRepository,
  PreparedReservationEquipment,
  PreparedReservationRoom,
  ReservationQueryFilters,
  ReservationStatus,
  ReservationWithDetails,
  ReservationsRevenusResponse,
  RoomRevenueStats,
  ReservationSeriesEntity,
  ReservationSeriesWithDetails,
  SeriesCreationResult,
  AnnulerSerieResult,
  ValiderSerieResult,
  RefuserSerieResult,
  RecurrenceInput,
} from './reservations.types';
import { reservationsRepository } from './reservations.repository';
import { tariffsService, TariffsService } from '../tariffs/tariffs.service';
import { UserProfileType } from '../tariffs/tariffs.types';
import { JwtUserPayload, USER_ROLES, UserProfileEntity } from '../auth/auth.types';
import { query } from '../../database/pool';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../errors/app-error';
import { logger } from '../../utils/logger';
import { IDocumentsRepository, documentsRepository } from '../documents/documents.repository';
import { IDocumentStorage, getDocumentStorage } from '../../services/storage';
import { INotificationSender, getNotificationSender } from '../../services/notifications';
import { generateConventionPdf } from './convention-pdf.generator';
import {
  technicalTasksService,
  TechnicalTasksService,
} from '../technical-tasks/technical-tasks.service';

export class ReservationsService {
  constructor(
    private repo: IReservationsRepository = reservationsRepository,
    private tariffs: TariffsService = tariffsService,
    private documentsRepo: IDocumentsRepository = documentsRepository,
    private getStorage: () => IDocumentStorage = () => getDocumentStorage(),
    private getNotificationSenderInstance: () => Promise<INotificationSender> = () =>
      getNotificationSender(),
    private techTasks: TechnicalTasksService = technicalTasksService,
  ) {}

  /**
   * Vérifie que l'usager demandeur dispose d'un profil complet dans `user_profiles`.
   * Si incomplet, lève une erreur explicite invitant à le compléter.
   */
  async checkUserProfileCompleteness(userId: string): Promise<UserProfileEntity> {
    const res = await query<UserProfileEntity>(
      'SELECT * FROM user_profiles WHERE user_id = $1 LIMIT 1;',
      [userId],
    );

    const profile = res.rows[0];

    if (
      !profile ||
      !profile.nom?.trim() ||
      !profile.prenom?.trim() ||
      !profile.telephone?.trim() ||
      !profile.adresse_ligne1?.trim() ||
      !profile.code_postal?.trim() ||
      !profile.ville?.trim() ||
      !profile.profile_type
    ) {
      throw new BadRequestError(
        "Votre profil utilisateur est incomplet. Veuillez compléter l'ensemble de vos informations de profil (nom, prénom, téléphone, adresse, code postal, ville) avant de pouvoir effectuer une réservation.",
      );
    }

    return profile;
  }

  /**
   * Point d'entrée de création d'une réservation (ponctuelle ou récurrente / série).
   */
  createReservation(
    userId: string,
    input: CreateReservationInput & { recurrence: RecurrenceInput },
    options?: { correlationId?: string },
  ): Promise<SeriesCreationResult>;
  createReservation(
    userId: string,
    input: CreateReservationInput & { recurrence?: undefined },
    options?: { correlationId?: string },
  ): Promise<ReservationWithDetails>;
  createReservation(
    userId: string,
    input: CreateReservationInput,
    options?: { correlationId?: string },
  ): Promise<ReservationWithDetails | SeriesCreationResult>;
  async createReservation(
    userId: string,
    input: CreateReservationInput,
    options?: { correlationId?: string },
  ): Promise<ReservationWithDetails | SeriesCreationResult> {
    if (input.recurrence) {
      return this.createReservationSeries(userId, input, options);
    }
    return this.createSingleReservation(userId, input, options);
  }

  /**
   * Création d'une réservation ponctuelle unitaire
   */
  async createSingleReservation(
    userId: string,
    input: CreateReservationInput,
    options?: {
      correlationId?: string;
      serieId?: string | null;
      occurrenceIndex?: number | null;
    },
  ): Promise<ReservationWithDetails> {
    logger.info('Début de création de réservation unitaire', {
      context: 'ReservationsService.createSingleReservation',
      correlationId: options?.correlationId,
      meta: {
        userId,
        titreEvenement: input.titreEvenement,
        natureEvenement: input.natureEvenement,
        creneauxCount: input.creneaux.length,
        equipementsCount: input.equipements?.length ?? 0,
        serieId: options?.serieId,
        occurrenceIndex: options?.occurrenceIndex,
      },
    });

    // 1. Contrôle d'exhaustivité du profil demandeur
    const userProfile = await this.checkUserProfileCompleteness(userId);

    // 2. Résolution des tarifs de chaque créneau de salle
    const preparedRooms: PreparedReservationRoom[] = [];
    for (const slot of input.creneaux) {
      const dateDebut = new Date(slot.dateDebut);
      const dateFin = new Date(slot.dateFin);

      if (dateFin.getTime() <= dateDebut.getTime()) {
        throw new BadRequestError(
          `La date de fin (${slot.dateFin}) doit être strictement postérieure à la date de début (${slot.dateDebut}).`,
        );
      }

      const dateStr = slot.dateDebut.split('T')[0];
      const roomTariff = await this.tariffs.resolveRoomTariff(
        slot.roomId,
        userProfile.profile_type as UserProfileType,
        dateStr,
        slot.uniteTarification || 'JOURNEE',
        options?.correlationId,
      );

      if (!roomTariff) {
        throw new BadRequestError(
          `Aucun tarif applicable n'a été trouvé pour la salle demandée [${slot.roomId}] à la date du ${dateStr} pour votre profil [${userProfile.profile_type}].`,
        );
      }

      preparedRooms.push({
        roomId: slot.roomId,
        dateDebut,
        dateFin,
        tariffId: roomTariff.id,
        prixTtcCentimes: roomTariff.prix_ttc_centimes,
        cautionCentimes: roomTariff.caution_centimes ?? 0,
        prixHtCentimes: roomTariff.prix_ht_centimes,
      });
    }

    // 3. Résolution des tarifs pour les matériels associés le cas échéant
    const preparedEquipments: PreparedReservationEquipment[] = [];
    if (input.equipements && input.equipements.length > 0) {
      for (const equip of input.equipements) {
        const equipRes = await query<{
          id: string;
          nom: string;
          caution_unitaire_centimes: number;
        }>('SELECT id, nom, caution_unitaire_centimes FROM equipment WHERE id = $1;', [
          equip.equipmentId,
        ]);

        if (equipRes.rows.length === 0) {
          throw new NotFoundError(`Le matériel communal [${equip.equipmentId}] n'existe pas.`);
        }

        const baseEquip = equipRes.rows[0];
        const dateDebut = equip.dateDebut ? new Date(equip.dateDebut) : preparedRooms[0].dateDebut;
        const dateFin = equip.dateFin ? new Date(equip.dateFin) : preparedRooms[0].dateFin;

        if (dateFin.getTime() <= dateDebut.getTime()) {
          throw new BadRequestError(
            `La date de fin de location du matériel (${dateFin.toISOString()}) doit être strictement postérieure à la date de début.`,
          );
        }

        const dateStr = (equip.dateDebut || input.creneaux[0].dateDebut).split('T')[0];
        const equipTariff = await this.tariffs.resolveEquipmentTariff(
          equip.equipmentId,
          userProfile.profile_type as UserProfileType,
          dateStr,
          equip.uniteTarification || 'UNITE_JOUR',
          options?.correlationId,
        );

        let prixUnitaireTtc = 0;
        let prixUnitaireHt = 0;
        let cautionCentimes = (baseEquip.caution_unitaire_centimes ?? 0) * equip.quantite;
        let tariffId: string | null = null;

        if (equipTariff) {
          tariffId = equipTariff.id;
          prixUnitaireTtc = equipTariff.prix_ttc_centimes;
          prixUnitaireHt = equipTariff.prix_ht_centimes;
          if (
            equipTariff.caution_unitaire_centimes !== undefined &&
            equipTariff.caution_unitaire_centimes !== null
          ) {
            cautionCentimes = equipTariff.caution_unitaire_centimes * equip.quantite;
          }
        }

        preparedEquipments.push({
          equipmentId: equip.equipmentId,
          quantite: equip.quantite,
          dateDebut,
          dateFin,
          tariffId,
          prixUnitaireTtcCentimes: prixUnitaireTtc,
          prixTotalTtcCentimes: prixUnitaireTtc * equip.quantite,
          cautionCentimes,
          prixHtCentimes: prixUnitaireHt * equip.quantite,
        });
      }
    }

    // 4. Calculs financiers certifiés
    const montantTotalTtcCentimes =
      preparedRooms.reduce((sum, r) => sum + r.prixTtcCentimes, 0) +
      preparedEquipments.reduce((sum, e) => sum + e.prixTotalTtcCentimes, 0);

    const montantTotalHtCentimes =
      preparedRooms.reduce((sum, r) => sum + (r.prixHtCentimes ?? 0), 0) +
      preparedEquipments.reduce((sum, e) => sum + (e.prixHtCentimes ?? 0), 0);

    const cautionTotaleCentimes =
      preparedRooms.reduce((sum, r) => sum + r.cautionCentimes, 0) +
      preparedEquipments.reduce((sum, e) => sum + e.cautionCentimes, 0);

    // 5. Enregistrement transactionnel
    const reservation = await this.repo.createReservation({
      userId,
      serieId: options?.serieId ?? null,
      occurrenceIndex: options?.occurrenceIndex ?? null,
      titreEvenement: input.titreEvenement,
      natureEvenement: input.natureEvenement,
      nombrePersonnesAttendu: input.nombrePersonnesAttendu,
      montantTotalHtCentimes,
      montantTotalTtcCentimes,
      cautionTotaleCentimes,
      rooms: preparedRooms,
      equipments: preparedEquipments,
    });

    logger.info('Réservation créée avec succès', {
      context: 'ReservationsService.createSingleReservation',
      correlationId: options?.correlationId,
      meta: {
        reservationId: reservation.id,
        reference: reservation.reference,
        statut: reservation.statut,
        montantTotalTtcCentimes: reservation.montant_total_ttc_centimes,
      },
    });

    return reservation;
  }

  /**
   * Création d'une série récurrente d'occurrences
   */
  async createReservationSeries(
    userId: string,
    input: CreateReservationInput,
    options?: { correlationId?: string },
  ): Promise<SeriesCreationResult> {
    const recurrence = input.recurrence!;
    const frequence = recurrence.frequence;
    const intervalle =
      recurrence.intervalle && recurrence.intervalle > 0 ? recurrence.intervalle : 1;
    const modeConflit = recurrence.modeConflit || 'IGNORER_CONFLITS';

    if (!input.creneaux || input.creneaux.length === 0) {
      throw new BadRequestError(
        'Au moins un créneau horaire est requis pour initialiser la série.',
      );
    }

    const firstSlot = input.creneaux[0];
    const baseStartDate = new Date(firstSlot.dateDebut);
    const baseEndDate = new Date(firstSlot.dateFin);

    if (baseEndDate.getTime() <= baseStartDate.getTime()) {
      throw new BadRequestError(
        'La date de fin doit être strictement postérieure à la date de début.',
      );
    }

    const slotDurationMs = baseEndDate.getTime() - baseStartDate.getTime();
    const maxOccurrences = Math.min(recurrence.nombreOccurrences || 52, 52);
    const endDateLimit = recurrence.dateFinSerie ? new Date(recurrence.dateFinSerie) : null;

    const plannedOccurrences: Array<{
      index: number;
      creneaux: typeof input.creneaux;
      dateDebut: Date;
      dateFin: Date;
    }> = [];

    let currStart = new Date(baseStartDate);
    let count = 0;

    while (count < maxOccurrences) {
      if (endDateLimit && currStart.getTime() > endDateLimit.getTime()) {
        break;
      }

      const currEnd = new Date(currStart.getTime() + slotDurationMs);

      const occurrenceSlots = input.creneaux.map(slot => {
        const originalStart = new Date(slot.dateDebut);
        const originalEnd = new Date(slot.dateFin);
        const deltaStart = originalStart.getTime() - baseStartDate.getTime();
        const duration = originalEnd.getTime() - originalStart.getTime();

        const slotStart = new Date(currStart.getTime() + deltaStart);
        const slotEnd = new Date(slotStart.getTime() + duration);

        return {
          ...slot,
          dateDebut: slotStart.toISOString(),
          dateFin: slotEnd.toISOString(),
        };
      });

      plannedOccurrences.push({
        index: count + 1,
        creneaux: occurrenceSlots,
        dateDebut: new Date(currStart),
        dateFin: new Date(currEnd),
      });

      count++;

      if (frequence === 'HEBDOMADAIRE') {
        currStart = new Date(currStart.getTime() + 7 * 24 * 60 * 60 * 1000 * intervalle);
      } else if (frequence === 'MENSUELLE') {
        const nextMonth = new Date(currStart);
        nextMonth.setMonth(nextMonth.getMonth() + intervalle);
        currStart = nextMonth;
      } else {
        break;
      }
    }

    if (plannedOccurrences.length === 0) {
      throw new BadRequestError(
        'Aucune occurrence valide n’a pu être générée avec les critères de récurrence.',
      );
    }

    let seriesEntity: ReservationSeriesEntity;
    if (this.repo.createReservationSeries) {
      seriesEntity = await this.repo.createReservationSeries({
        userId,
        titre: input.titreEvenement,
        natureEvenement: input.natureEvenement,
        nombrePersonnesAttendu: input.nombrePersonnesAttendu,
        frequence,
        intervalle,
        dateDebutSerie: plannedOccurrences[0].dateDebut,
        dateFinSerie: plannedOccurrences[plannedOccurrences.length - 1].dateFin,
        occurrencesDemandees: plannedOccurrences.length,
      });
    } else {
      seriesEntity = {
        id: 'series-' + Date.now(),
        reference: `SER-${new Date().getFullYear()}-000001`,
        user_id: userId,
        titre: input.titreEvenement,
        nature_evenement: input.natureEvenement,
        nombre_personnes_attendu: input.nombrePersonnesAttendu ?? null,
        frequence,
        intervalle,
        date_debut_serie: plannedOccurrences[0].dateDebut,
        date_fin_serie: plannedOccurrences[plannedOccurrences.length - 1].dateFin,
        occurrences_demandees: plannedOccurrences.length,
        occurrences_creees: 0,
        statut_serie: 'EN_ATTENTE_INSTRUCTION',
        decision_par_user_id: null,
        date_decision: null,
        motif_refus: null,
        motif_annulation: null,
        created_at: new Date(),
        updated_at: new Date(),
      };
    }

    const occurrencesCreees: ReservationWithDetails[] = [];
    const occurrencesEnConflit: Array<{
      occurrenceIndex: number;
      dateDebut: string;
      dateFin: string;
      motif: string;
    }> = [];

    for (const occ of plannedOccurrences) {
      try {
        const singleInput: CreateReservationInput = {
          ...input,
          recurrence: undefined,
          creneaux: occ.creneaux,
        };

        const res = await this.createSingleReservation(userId, singleInput, {
          correlationId: options?.correlationId,
          serieId: seriesEntity.id,
          occurrenceIndex: occ.index,
        });

        occurrencesCreees.push(res);
      } catch (err: any) {
        if (err instanceof ConflictError) {
          if (modeConflit === 'TOUT_OU_RIEN') {
            for (const created of occurrencesCreees) {
              try {
                await this.repo.annulerReservation(created.id, userId, 'Annulation tout-ou-rien');
              } catch (_) {}
            }
            if (this.repo.annulerSerie) {
              try {
                await this.repo.annulerSerie(
                  seriesEntity.id,
                  userId,
                  'Annulation tout-ou-rien : conflit détecté',
                );
              } catch (_) {}
            }
            throw new ConflictError(
              `Conflit détecté sur l'occurrence ${occ.index} (${occ.dateDebut.toISOString()}). La série a été interrompue conformément au mode tout-ou-rien.`,
            );
          } else {
            occurrencesEnConflit.push({
              occurrenceIndex: occ.index,
              dateDebut: occ.dateDebut.toISOString(),
              dateFin: occ.dateFin.toISOString(),
              motif: err.message,
            });
          }
        } else {
          throw err;
        }
      }
    }

    if (this.repo.updateSeriesOccurrencesCount) {
      await this.repo.updateSeriesOccurrencesCount(seriesEntity.id, occurrencesCreees.length);
    }
    seriesEntity.occurrences_creees = occurrencesCreees.length;

    const result: SeriesCreationResult = {
      isSeries: true,
      serie: seriesEntity,
      totalDemandees: plannedOccurrences.length,
      occurrencesCreees,
      occurrencesEnConflit,
    };

    return result;
  }

  /**
   * Consultation d'une série par son identifiant
   */
  async getSeriesById(
    seriesId: string,
    user: JwtUserPayload,
    correlationId?: string,
  ): Promise<ReservationSeriesWithDetails> {
    if (!this.repo.findSeriesById) {
      throw new NotFoundError(`Série [${seriesId}] introuvable.`);
    }

    const serie = await this.repo.findSeriesById(seriesId);
    if (!serie) {
      throw new NotFoundError(`La série de réservations [${seriesId}] n'existe pas.`);
    }

    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isManager && serie.user_id !== user.sub) {
      throw new ForbiddenError("Vous n'êtes pas autorisé à consulter cette série.");
    }

    return serie;
  }

  /**
   * Consultation de l'ensemble des séries d'un utilisateur
   */
  async getUserSeries(userId: string): Promise<ReservationSeriesWithDetails[]> {
    if (!this.repo.findSeriesByUserId) {
      return [];
    }
    return this.repo.findSeriesByUserId(userId);
  }

  /**
   * Annulation de série (occurrences futures non terminées)
   */
  async annulerSerie(
    seriesId: string,
    user: JwtUserPayload,
    motifAnnulation?: string | null,
    aPartirDeDate?: Date | null,
  ): Promise<AnnulerSerieResult> {
    if (!this.repo.annulerSerie || !this.repo.findSeriesById) {
      throw new BadRequestError('Annulation de série non supportée.');
    }

    const serie = await this.repo.findSeriesById(seriesId);
    if (!serie) {
      throw new NotFoundError(`La série [${seriesId}] n'existe pas.`);
    }

    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isManager && serie.user_id !== user.sub) {
      throw new ForbiddenError("Vous n'êtes pas autorisé à annuler cette série.");
    }

    return this.repo.annulerSerie(seriesId, user.sub, motifAnnulation, aPartirDeDate);
  }

  /**
   * Validation d'une série entière par un gestionnaire ou administrateur
   */
  async validerSerie(seriesId: string, user: JwtUserPayload): Promise<ValiderSerieResult> {
    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isManager) {
      throw new ForbiddenError('Seul un gestionnaire ou un administrateur peut valider une série.');
    }

    if (!this.repo.validerSerie) {
      throw new BadRequestError('Validation de série non supportée.');
    }

    return this.repo.validerSerie(seriesId, user.sub);
  }

  /**
   * Refus d'une série entière par un gestionnaire ou administrateur
   */
  async refuserSerie(
    seriesId: string,
    user: JwtUserPayload,
    motifRefus: string,
  ): Promise<RefuserSerieResult> {
    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isManager) {
      throw new ForbiddenError('Seul un gestionnaire ou un administrateur peut refuser une série.');
    }

    if (!motifRefus || motifRefus.trim().length === 0) {
      throw new BadRequestError('Un motif de refus motivé est obligatoire.');
    }

    if (!this.repo.refuserSerie) {
      throw new BadRequestError('Refus de série non supporté.');
    }

    return this.repo.refuserSerie(seriesId, user.sub, motifRefus.trim());
  }

  /**
   * Consultation d'une réservation par son identifiant.
   * Contrôle strict d'autorisation : le citoyen ne peut accéder qu'à ses réservations.
   */
  async getReservationById(
    id: string,
    user: JwtUserPayload,
    correlationId?: string,
  ): Promise<ReservationWithDetails> {
    const reservation = await this.repo.findById(id);

    if (!reservation) {
      throw new NotFoundError(`La réservation [${id}] n'existe pas.`);
    }

    const isManager =
      user.role === USER_ROLES.GESTIONNAIRE || user.role === USER_ROLES.ADMINISTRATEUR;

    if (!isManager && reservation.user_id !== user.sub) {
      logger.warn("Tentative d'accès non autorisé à une réservation", {
        context: 'ReservationsService.getReservationById',
        correlationId,
        meta: {
          reservationId: id,
          requestingUserId: user.sub,
          ownerUserId: reservation.user_id,
        },
      });
      throw new ForbiddenError("Vous n'êtes pas autorisé à consulter cette réservation.");
    }

    return reservation;
  }

  /**
   * Consultation des réservations de l'usager connecté
   */
  async getUserReservations(
    userId: string,
    filters?: {
      page?: number;
      limit?: number;
      statut?: ReservationStatus;
      dateDebut?: string | Date;
      dateFin?: string | Date;
    },
    correlationId?: string,
  ): Promise<{ items: ReservationWithDetails[]; total: number }> {
    logger.info('Consultation des réservations usager', {
      context: 'ReservationsService.getUserReservations',
      correlationId,
      meta: {
        userId,
        page: filters?.page,
        statut: filters?.statut,
        dateDebut: filters?.dateDebut,
        dateFin: filters?.dateFin,
      },
    });

    return this.repo.findByUserId(userId, filters);
  }

  /**
   * Consultation globale des réservations pour les gestionnaires et administrateurs
   */
  async getAllReservations(
    filters?: ReservationQueryFilters,
    correlationId?: string,
  ): Promise<{ items: ReservationWithDetails[]; total: number }> {
    logger.info('Consultation globale des réservations', {
      context: 'ReservationsService.getAllReservations',
      correlationId,
      meta: { filters },
    });

    return this.repo.findAll(filters);
  }

  /**
   * Validation d'une réservation en attente d'instruction par un gestionnaire.
   */
  async validerReservation(
    reservationId: string,
    gestionnaireUser: JwtUserPayload,
    correlationId?: string,
  ): Promise<ReservationWithDetails> {
    logger.info('Instruction : validation de la réservation', {
      context: 'ReservationsService.validerReservation',
      correlationId,
      meta: { reservationId, gestionnaireId: gestionnaireUser.sub },
    });

    const updated = await this.repo.validerReservation(reservationId, gestionnaireUser.sub);

    // Génération et rattachement de la convention d'occupation temporaire (type CONVENTION)
    try {
      const convReference = `CONV-${updated.reference}`;
      const existingDoc = await this.documentsRepo.findByReference(convReference);

      if (!existingDoc) {
        let communeInfo:
          | {
              nomCommune?: string;
              codePostal?: string;
              adresse?: string;
              siret?: string;
              telephone?: string;
              emailContact?: string;
            }
          | undefined;
        try {
          const commRes = await query<{
            nom_commune: string;
            code_postal: string;
            adresse: string | null;
            siret: string | null;
            telephone: string | null;
            email_contact: string | null;
          }>(
            'SELECT nom_commune, code_postal, adresse, siret, telephone, email_contact FROM commune_config WHERE id = 1 LIMIT 1;',
          );
          const c = commRes.rows[0];
          if (c) {
            communeInfo = {
              nomCommune: c.nom_commune,
              codePostal: c.code_postal,
              adresse: c.adresse ?? undefined,
              siret: c.siret ?? undefined,
              telephone: c.telephone ?? undefined,
              emailContact: c.email_contact ?? undefined,
            };
          }
        } catch {
          // Repli neutre dans generateConventionPdf si commune_config indisponible
        }
        const pdfBuffer = generateConventionPdf(updated, communeInfo);
        const filename = `convention_${updated.reference.toLowerCase()}.pdf`;
        const storage = this.getStorage();

        const uploadResult = await storage.uploadFile(pdfBuffer, {
          filename,
          mimeType: 'application/pdf',
          userId: updated.user_id,
          documentType: 'CONVENTION',
          customMetadata: {
            reservation_id: updated.id,
            reservation_reference: updated.reference,
            titre_evenement: updated.titre_evenement,
          },
        });

        try {
          await this.documentsRepo.create({
            reference: convReference,
            type: 'CONVENTION',
            nom_fichier: filename,
            mime_type: 'application/pdf',
            taille_octets: pdfBuffer.length,
            storage_uri: uploadResult.storageUri,
            checksum_sha256: uploadResult.checksumSha256,
            uploader_user_id: updated.user_id,
            metadata: {
              reservation_id: updated.id,
              reservation_reference: updated.reference,
              titre_evenement: updated.titre_evenement,
              validated_by_user_id: gestionnaireUser.sub,
              date_validation: updated.date_decision
                ? new Date(updated.date_decision).toISOString()
                : new Date().toISOString(),
            },
          });
        } catch (createErr) {
          try {
            await storage.deleteFile(uploadResult.storageUri);
          } catch (cleanErr) {
            logger.warn('Échec du nettoyage du fichier physique de convention orphelin', {
              context: 'ReservationsService.validerReservation',
              correlationId,
              meta: { storageUri: uploadResult.storageUri, error: (cleanErr as Error)?.message },
            });
          }
          throw createErr;
        }

        logger.info(`Convention générée et stockée pour la réservation ${updated.reference}`, {
          context: 'ReservationsService.validerReservation',
          correlationId,
          meta: {
            reservationId: updated.id,
            documentReference: convReference,
            storageUri: uploadResult.storageUri,
            checksumSha256: uploadResult.checksumSha256,
            tailleOctets: pdfBuffer.length,
          },
        });
      }
    } catch (docError: unknown) {
      logger.error('Erreur lors de la génération du document de convention', {
        context: 'ReservationsService.validerReservation',
        correlationId,
        meta: { reservationId: updated.id, error: (docError as Error)?.message },
      });
      // Idempotence : la validation principale est préservée
    }

    // Déclenchement de la notification email de confirmation (non-bloquant)
    try {
      const recipientEmail = updated.demandeur?.email;
      if (recipientEmail) {
        const sender = await this.getNotificationSenderInstance();
        const roomsList = (updated.rooms || [])
          .map(
            r =>
              `${r.room_nom || 'Salle'} (du ${new Date(r.date_debut).toLocaleDateString('fr-FR')} au ${new Date(r.date_fin).toLocaleDateString('fr-FR')})`,
          )
          .join(', ');

        const subject = `[PubliLoc] Confirmation de votre réservation ${updated.reference}`;
        const text =
          `Bonjour ${updated.demandeur?.prenom || ''} ${updated.demandeur?.nom || ''},\n\n` +
          `Nous avons le plaisir de vous informer que votre demande de réservation "${updated.titre_evenement}" (Réf : ${updated.reference}) a été validée par les services de la mairie.\n\n` +
          `Détails de la réservation :\n` +
          `- Référence : ${updated.reference}\n` +
          `- Événement : ${updated.titre_evenement}\n` +
          (roomsList ? `- Salle(s) réservée(s) : ${roomsList}\n` : '') +
          `- Montant total TTC : ${(updated.montant_total_ttc_centimes / 100).toFixed(2)} €\n` +
          `- Caution : ${(updated.caution_totale_centimes / 100).toFixed(2)} €\n\n` +
          `Votre convention d'occupation temporaire a été générée et est consultable dans votre espace citoyen.\n\n` +
          `Cordialement,\nLe Service Fêtes et Cérémonies de PubliLoc`;

        const html =
          `<div style="font-family: sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 20px;">` +
          `<h2 style="color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px;">Confirmation de réservation</h2>` +
          `<p>Bonjour <strong>${updated.demandeur?.prenom || ''} ${updated.demandeur?.nom || ''}</strong>,</p>` +
          `<p>Nous avons le plaisir de vous informer que votre demande de réservation pour l'événement <em>"${updated.titre_evenement}"</em> a été <strong>validée</strong> par les services municipaux.</p>` +
          `<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">` +
          `<p style="margin: 4px 0;"><strong>Référence :</strong> ${updated.reference}</p>` +
          `<p style="margin: 4px 0;"><strong>Événement :</strong> ${updated.titre_evenement}</p>` +
          (roomsList
            ? `<p style="margin: 4px 0;"><strong>Salle(s) :</strong> ${roomsList}</p>`
            : '') +
          `<p style="margin: 4px 0;"><strong>Montant total TTC :</strong> ${(updated.montant_total_ttc_centimes / 100).toFixed(2)} €</p>` +
          `<p style="margin: 4px 0;"><strong>Caution :</strong> ${(updated.caution_totale_centimes / 100).toFixed(2)} €</p>` +
          `</div>` +
          `<p>Votre convention d'occupation temporaire a été générée et est disponible dans votre espace personnel.</p>` +
          `<p style="color: #64748b; font-size: 13px; margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 10px;">` +
          `Cet email a été envoyé automatiquement par la plateforme PubliLoc.` +
          `</p>` +
          `</div>`;

        await sender.send({
          to: recipientEmail,
          subject,
          text,
          html,
          metadata: {
            reservationId: updated.id,
            reservationReference: updated.reference,
            validatedByUserId: gestionnaireUser.sub,
          },
        });

        logger.info(
          `Notification de validation expédiée pour la réservation ${updated.reference}`,
          {
            context: 'ReservationsService.validerReservation',
            correlationId,
            meta: {
              reservationId: updated.id,
              reference: updated.reference,
              recipient: recipientEmail,
              provider: sender.providerName,
            },
          },
        );
      } else {
        logger.warn(
          `Aucune adresse email demandeur trouvée pour la réservation ${updated.reference}, notification ignorée`,
          {
            context: 'ReservationsService.validerReservation',
            correlationId,
            meta: { reservationId: updated.id },
          },
        );
      }
    } catch (notifErr: unknown) {
      logger.error('Erreur non-bloquante lors de l’envoi de la notification de validation', {
        context: 'ReservationsService.validerReservation',
        correlationId,
        meta: {
          reservationId: updated.id,
          reference: updated.reference,
          error: (notifErr as Error)?.message || String(notifErr),
        },
      });
      // Non-bloquant : la réservation reste validée
    }

    logger.info('Réservation validée avec succès', {
      context: 'ReservationsService.validerReservation',
      correlationId,
      meta: {
        reservationId: updated.id,
        reference: updated.reference,
        statut: updated.statut,
        dateDecision: updated.date_decision,
      },
    });

    // -------------------------------------------------------------------------
    // Phase 12 : Génération automatique des tâches de préparation de salle
    // -------------------------------------------------------------------------
    try {
      await this.techTasks.generatePreparationTasksForReservation({
        id: updated.id,
        reference: updated.reference,
        titre_evenement: updated.titre_evenement,
        rooms: updated.rooms,
      });
    } catch (taskErr: unknown) {
      logger.error(
        'Erreur non-bloquante lors de la génération automatique des tâches de préparation',
        {
          context: 'ReservationsService.validerReservation',
          correlationId,
          meta: {
            reservationId: updated.id,
            reference: updated.reference,
            error: (taskErr as Error)?.message || String(taskErr),
          },
        },
      );
    }

    return updated;
  }

  /**
   * Clôture d'une réservation validée par un gestionnaire ou administrateur.
   * - Passe le statut à TERMINEE
   * - Déclenche automatiquement les tâches de NETTOYAGE pour chaque salle
   */
  async cloturerReservation(
    reservationId: string,
    gestionnaireUser: JwtUserPayload,
    correlationId?: string,
  ): Promise<ReservationWithDetails> {
    logger.info('Clôture de la réservation', {
      context: 'ReservationsService.cloturerReservation',
      correlationId,
      meta: { reservationId, gestionnaireId: gestionnaireUser.sub },
    });

    const updated = await this.repo.cloturerReservation(reservationId, gestionnaireUser.sub);

    // Phase 12 : Génération automatique des tâches de nettoyage
    try {
      await this.techTasks.generateCleaningTasksForReservation({
        id: updated.id,
        reference: updated.reference,
        titre_evenement: updated.titre_evenement,
        rooms: updated.rooms,
      });
    } catch (taskErr: unknown) {
      logger.error(
        'Erreur non-bloquante lors de la génération automatique des tâches de nettoyage',
        {
          context: 'ReservationsService.cloturerReservation',
          correlationId,
          meta: {
            reservationId: updated.id,
            reference: updated.reference,
            error: (taskErr as Error)?.message || String(taskErr),
          },
        },
      );
    }

    logger.info('Réservation clôturée avec succès (statut TERMINEE)', {
      context: 'ReservationsService.cloturerReservation',
      correlationId,
      meta: {
        reservationId: updated.id,
        reference: updated.reference,
        statut: updated.statut,
      },
    });

    return updated;
  }

  /**
   * Refus d'une réservation en attente d'instruction par un gestionnaire.
   */
  async refuserReservation(
    reservationId: string,
    gestionnaireUser: JwtUserPayload,
    motifRefus: string,
    correlationId?: string,
  ): Promise<ReservationWithDetails> {
    logger.info('Instruction : refus de la réservation', {
      context: 'ReservationsService.refuserReservation',
      correlationId,
      meta: { reservationId, gestionnaireId: gestionnaireUser.sub, motifRefus },
    });

    const updated = await this.repo.refuserReservation(
      reservationId,
      gestionnaireUser.sub,
      motifRefus,
    );

    logger.info('Réservation refusée avec succès', {
      context: 'ReservationsService.refuserReservation',
      correlationId,
      meta: {
        reservationId: updated.id,
        reference: updated.reference,
        statut: updated.statut,
        motifRefus: updated.motif_refus,
        dateDecision: updated.date_decision,
      },
    });

    return updated;
  }

  /**
   * Annulation d'une réservation par l'usager propriétaire.
   * - Éligible uniquement si statut est EN_ATTENTE_INSTRUCTION ou VALIDEE
   * - Accessible uniquement à l'usager propriétaire (reservation.user_id === user.sub)
   * - motifAnnulation optionnel
   * - Les créneaux associés passent à ANNULE pour libérer la salle
   */
  async annulerReservation(
    reservationId: string,
    user: JwtUserPayload,
    motifAnnulation?: string | null,
    correlationId?: string,
  ): Promise<ReservationWithDetails> {
    logger.info("Demande d'annulation de réservation par l'usager", {
      context: 'ReservationsService.annulerReservation',
      correlationId,
      meta: { reservationId, requestingUserId: user.sub, motifAnnulation },
    });

    const updated = await this.repo.annulerReservation(reservationId, user.sub, motifAnnulation);

    logger.info('Réservation annulée par l’usager avec succès', {
      context: 'ReservationsService.annulerReservation',
      correlationId,
      meta: {
        reservationId: updated.id,
        reference: updated.reference,
        statut: updated.statut,
        motifAnnulation: updated.motif_annulation,
        dateDecision: updated.date_decision,
      },
    });

    return updated;
  }

  /**
   * Calcul des revenus générés sur une période donnée (Phase 15).
   * - Bornage temporel dateDebut / dateFin (repli sur le mois calendaire courant si omis)
   * - Prend en compte UNIQUEMENT les réservations dont le statut_paiement indique un encaissement effectif (ACOMPTE_REGLE, SOLDE_REGLE)
   * - Ventile les montants par salle municipale
   * - Calcule les revenus sur la période précédente de même durée pour déterminer la tendance en pourcentage
   */
  async getReservationsRevenus(params?: {
    dateDebut?: string;
    dateFin?: string;
    correlationId?: string;
  }): Promise<ReservationsRevenusResponse> {
    const now = new Date();

    // 1. Détermination des bornes de la période principale
    let start: Date;
    if (params?.dateDebut) {
      start = new Date(params.dateDebut);
      if (isNaN(start.getTime())) {
        throw new ValidationError(
          'Format de dateDebut invalide. Utilisez le format ISO (ex: 2026-09-01)',
        );
      }
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    }

    let end: Date;
    if (params?.dateFin) {
      end = new Date(params.dateFin);
      if (isNaN(end.getTime())) {
        throw new ValidationError(
          'Format de dateFin invalide. Utilisez le format ISO (ex: 2026-09-30)',
        );
      }
    } else {
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    if (end.getTime() <= start.getTime()) {
      throw new ValidationError(
        'La date de fin doit être strictement postérieure à la date de début.',
      );
    }

    const durationMs = end.getTime() - start.getTime();
    const durationDays = Math.round((durationMs / (1000 * 60 * 60 * 24)) * 100) / 100;

    // 2. Bornes de la période précédente de durée équivalente
    const prevEnd = new Date(start.getTime());
    const prevStart = new Date(start.getTime() - durationMs);

    const startIso = start.toISOString();
    const endIso = end.toISOString();
    const prevStartIso = prevStart.toISOString();
    const prevEndIso = prevEnd.toISOString();

    // 3. Récupération des encaissements de la période principale
    const rows = await this.repo.getPaidReservationsByPeriod(startIso, endIso);

    // Dédoublonnage des réservations pour le total global et décompte des dossiers payés
    const resMap = new Map<string, number>();
    for (const r of rows) {
      if (!resMap.has(r.reservation_id)) {
        resMap.set(r.reservation_id, Number(r.montant_total_ttc_centimes) || 0);
      }
    }

    let totalEncaisseTtcCentimes = 0;
    for (const montant of resMap.values()) {
      totalEncaisseTtcCentimes += montant;
    }

    // Répartition par salle
    // Une réservation peut comporter plusieurs salles ; on compte le montant associé à chaque salle
    const roomAggMap = new Map<
      string,
      {
        roomId: string;
        roomNom: string;
        roomCode: string;
        montantTotalTtcCentimes: number;
        reservationIds: Set<string>;
      }
    >();

    for (const row of rows) {
      let roomStats = roomAggMap.get(row.room_id);
      if (!roomStats) {
        roomStats = {
          roomId: row.room_id,
          roomNom: row.room_nom,
          roomCode: row.room_code,
          montantTotalTtcCentimes: 0,
          reservationIds: new Set<string>(),
        };
        roomAggMap.set(row.room_id, roomStats);
      }
      if (!roomStats.reservationIds.has(row.reservation_id)) {
        roomStats.reservationIds.add(row.reservation_id);
        roomStats.montantTotalTtcCentimes += Number(row.montant_total_ttc_centimes) || 0;
      }
    }

    const repartitionParSalle: RoomRevenueStats[] = Array.from(roomAggMap.values())
      .map(r => {
        const part =
          totalEncaisseTtcCentimes > 0
            ? Math.round((r.montantTotalTtcCentimes / totalEncaisseTtcCentimes) * 10000) / 100
            : 0;
        return {
          roomId: r.roomId,
          roomNom: r.roomNom,
          roomCode: r.roomCode,
          montantTotalTtcCentimes: r.montantTotalTtcCentimes,
          montantTotalTtcEuros: Math.round(r.montantTotalTtcCentimes) / 100,
          reservationsPayeesCount: r.reservationIds.size,
          partPourcentage: part,
        };
      })
      .sort(
        (a, b) =>
          b.montantTotalTtcCentimes - a.montantTotalTtcCentimes ||
          a.roomNom.localeCompare(b.roomNom),
      );

    // 4. Récupération des encaissements de la période précédente
    const prevRows = await this.repo.getPaidReservationsByPeriod(prevStartIso, prevEndIso);
    const prevResMap = new Map<string, number>();
    for (const pr of prevRows) {
      if (!prevResMap.has(pr.reservation_id)) {
        prevResMap.set(pr.reservation_id, Number(pr.montant_total_ttc_centimes) || 0);
      }
    }

    let totalEncaissePrecedentTtcCentimes = 0;
    for (const montant of prevResMap.values()) {
      totalEncaissePrecedentTtcCentimes += montant;
    }

    // 5. Calcul de la tendance (hausse/baisse en pourcentage)
    let tendancePourcentage: number | null = null;
    if (totalEncaissePrecedentTtcCentimes > 0) {
      const diff = totalEncaisseTtcCentimes - totalEncaissePrecedentTtcCentimes;
      tendancePourcentage = Math.round((diff / totalEncaissePrecedentTtcCentimes) * 10000) / 100;
    } else if (totalEncaisseTtcCentimes > 0) {
      // De 0 à un montant positif : +100% de nouvelle activité par convention
      tendancePourcentage = 100;
    } else {
      // 0 sur les deux périodes
      tendancePourcentage = 0;
    }

    logger.info('Calcul des revenus générés par les réservations réalisé avec succès', {
      context: 'ReservationsService.getReservationsRevenus',
      correlationId: params?.correlationId,
      meta: {
        dateDebut: startIso,
        dateFin: endIso,
        totalEncaisseTtcCentimes,
        totalEncaissePrecedentTtcCentimes,
        tendancePourcentage,
        reservationsPayeesCount: resMap.size,
        sallesVentileesCount: repartitionParSalle.length,
      },
    });

    return {
      dateDebut: startIso,
      dateFin: endIso,
      dateDebutPrecedente: prevStartIso,
      dateFinPrecedente: prevEndIso,
      dureeJours: durationDays,
      totalEncaisseTtcCentimes,
      totalEncaisseTtcEuros: Math.round(totalEncaisseTtcCentimes) / 100,
      totalEncaissePrecedentTtcCentimes,
      totalEncaissePrecedentTtcEuros: Math.round(totalEncaissePrecedentTtcCentimes) / 100,
      tendancePourcentage,
      reservationsPayeesCount: resMap.size,
      repartitionParSalle,
    };
  }
}

export const reservationsService = new ReservationsService();

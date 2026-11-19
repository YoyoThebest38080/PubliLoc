'use client';

import React, { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, AlertTriangle, CheckCircle2 } from 'lucide-react';

export interface RoomAvailabilityCalendarProps {
  unavailableDates: string[]; // Format: YYYY-MM-DD
  startDate: string; // Format: YYYY-MM-DD
  endDate: string; // Format: YYYY-MM-DD
  onSelectRange: (start: string, end: string) => void;
  isLoading?: boolean;
  roomActif?: boolean;
}

const MONTH_NAMES = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function toIsoDate(year: number, month: number, day: number): string {
  const y = year.toString();
  const m = (month + 1).toString().padStart(2, '0');
  const d = day.toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RoomAvailabilityCalendar({
  unavailableDates = [],
  startDate,
  endDate,
  onSelectRange,
  isLoading = false,
  roomActif = true,
}: RoomAvailabilityCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => {
    const y = today.getFullYear();
    const m = (today.getMonth() + 1).toString().padStart(2, '0');
    const d = today.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [today]);

  // Initialiser le calendrier sur le mois de la date sélectionnée ou aujourd'hui
  const [currentYear, setCurrentYear] = useState<number>(() => {
    if (startDate) {
      const parts = startDate.split('-');
      if (parts.length === 3) return parseInt(parts[0], 10);
    }
    return today.getFullYear();
  });

  const [currentMonth, setCurrentMonth] = useState<number>(() => {
    if (startDate) {
      const parts = startDate.split('-');
      if (parts.length === 3) return parseInt(parts[1], 10) - 1;
    }
    return today.getMonth();
  });

  const unavailableSet = useMemo(() => new Set(unavailableDates), [unavailableDates]);

  // Calcul du nombre de jours et de l'offset du premier jour (lundi = 0)
  const calendarDays = useMemo(() => {
    const firstDay = new Date(currentYear, currentMonth, 1);
    const lastDay = new Date(currentYear, currentMonth + 1, 0);
    const totalDays = lastDay.getDate();

    // getDay() renvoie 0 pour Dimanche, 1 pour Lundi ... 6 pour Samedi
    // On convertit en index Lundi=0 ... Dimanche=6
    let startDayOfWeek = firstDay.getDay() - 1;
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const days: {
      dayNumber: number;
      dateStr: string;
      isPast: boolean;
      isUnavailable: boolean;
      isToday: boolean;
    }[] = [];

    for (let d = 1; d <= totalDays; d++) {
      const dateStr = toIsoDate(currentYear, currentMonth, d);
      const isPast = dateStr < todayStr;
      const isUnavailable = !roomActif || unavailableSet.has(dateStr);
      const isToday = dateStr === todayStr;

      days.push({
        dayNumber: d,
        dateStr,
        isPast,
        isUnavailable,
        isToday,
      });
    }

    return {
      offset: startDayOfWeek,
      days,
    };
  }, [currentYear, currentMonth, todayStr, unavailableSet, roomActif]);

  // Analyse de la période sélectionnée
  const periodAnalysis = useMemo(() => {
    if (!startDate) return { hasConflict: false, conflictingDates: [], totalDays: 0 };

    const end = endDate || startDate;
    const [y1, m1, d1] = startDate.split('-').map(n => parseInt(n, 10));
    const [y2, m2, d2] = end.split('-').map(n => parseInt(n, 10));

    const startD = new Date(y1, m1 - 1, d1);
    const endD = new Date(y2, m2 - 1, d2);

    if (endD.getTime() < startD.getTime()) {
      return { hasConflict: true, conflictingDates: [startDate], totalDays: 1 };
    }

    const conflicting: string[] = [];
    let count = 0;
    const curr = new Date(startD);

    while (curr.getTime() <= endD.getTime()) {
      count++;
      const y = curr.getFullYear();
      const m = (curr.getMonth() + 1).toString().padStart(2, '0');
      const d = curr.getDate().toString().padStart(2, '0');
      const curStr = `${y}-${m}-${d}`;

      if (curStr < todayStr || !roomActif || unavailableSet.has(curStr)) {
        conflicting.push(curStr);
      }

      curr.setDate(curr.getDate() + 1);
    }

    return {
      hasConflict: conflicting.length > 0,
      conflictingDates: conflicting,
      totalDays: count,
    };
  }, [startDate, endDate, todayStr, roomActif, unavailableSet]);

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(y => y - 1);
    } else {
      setCurrentMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(y => y + 1);
    } else {
      setCurrentMonth(m => m + 1);
    }
  };

  const handleGoToday = () => {
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth());
  };

  const handleDayClick = (dateStr: string, isPast: boolean) => {
    if (isPast) return; // Dates passées non sélectionnables

    if (!startDate || (startDate && endDate)) {
      // Début d'une nouvelle sélection
      onSelectRange(dateStr, '');
    } else if (startDate && !endDate) {
      if (dateStr >= startDate) {
        onSelectRange(startDate, dateStr);
      } else {
        onSelectRange(dateStr, '');
      }
    }
  };

  const effectiveEnd = endDate || startDate;

  return (
    <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-4 space-y-3.5">
      {/* Header du calendrier : mois, année et boutons de navigation */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-[var(--theme-primary)]" />
          <h4 className="text-sm font-bold text-slate-900 tracking-tight">
            {MONTH_NAMES[currentMonth]} {currentYear}
          </h4>
          {isLoading && (
            <span className="text-xxs text-slate-400 animate-pulse">Chargement des disponibilités...</span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleGoToday}
            className="text-xxs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 px-2 py-1 rounded-md transition-colors"
            title="Revenir au mois courant"
          >
            Aujourd&apos;hui
          </button>
          <button
            type="button"
            onClick={handlePrevMonth}
            className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
            aria-label="Mois précédent"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))]"
            aria-label="Mois suivant"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Grille des jours */}
      <div className="space-y-1">
        {/* Noms des jours de la semaine */}
        <div className="grid grid-cols-7 gap-1 text-center text-xxs font-bold text-slate-500 pb-1">
          {DAY_NAMES.map((name, idx) => (
            <div key={idx} className="py-1">
              {name}
            </div>
          ))}
        </div>

        {/* Jours du mois */}
        <div className="grid grid-cols-7 gap-1">
          {/* Cellules vides d'offset */}
          {Array.from({ length: calendarDays.offset }).map((_, idx) => (
            <div key={`offset-${idx}`} className="h-10 rounded-lg opacity-0 pointer-events-none" />
          ))}

          {/* Jours effectifs */}
          {calendarDays.days.map(day => {
            const isStart = startDate === day.dateStr;
            const isEnd = effectiveEnd === day.dateStr;
            const inRange =
              startDate &&
              effectiveEnd &&
              day.dateStr >= startDate &&
              day.dateStr <= effectiveEnd;

            // Détermination du style selon l'état
            let bgClass = 'bg-white border-slate-200 text-slate-700';
            let statusDot = null;
            let titleText = `Date disponible : ${day.dateStr}`;

            if (day.isPast) {
              bgClass = 'bg-slate-100/70 border-transparent text-slate-300 cursor-not-allowed';
              titleText = `Date passée : ${day.dateStr}`;
            } else if (day.isUnavailable) {
              bgClass = 'bg-rose-50 border-rose-200/80 text-rose-800 hover:bg-rose-100 cursor-pointer';
              statusDot = <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />;
              titleText = `Jour indisponible / déjà réservé : ${day.dateStr}`;
            } else {
              bgClass =
                'bg-emerald-50/60 border-emerald-200/70 text-emerald-900 hover:bg-emerald-100/80 cursor-pointer';
              statusDot = <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />;
              titleText = `Jour disponible : ${day.dateStr}`;
            }

            // Surbrillance de la sélection
            if (inRange && !day.isPast) {
              if (periodAnalysis.hasConflict) {
                // Conflit dans la sélection
                if (isStart || isEnd) {
                  bgClass = 'bg-rose-600 border-rose-700 text-white font-bold ring-2 ring-rose-300 shadow-xs';
                  statusDot = <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />;
                } else {
                  bgClass = 'bg-rose-100 border-rose-300 text-rose-900 font-medium';
                }
              } else {
                // Sélection valide
                if (isStart || isEnd) {
                  bgClass = 'bg-blue-600 border-blue-700 text-white font-bold ring-2 ring-blue-300 shadow-xs';
                  statusDot = <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />;
                } else {
                  bgClass = 'bg-blue-100 border-blue-200 text-blue-900 font-medium';
                }
              }
            }

            return (
              <button
                key={day.dateStr}
                type="button"
                disabled={day.isPast}
                onClick={() => handleDayClick(day.dateStr, day.isPast)}
                title={titleText}
                aria-label={titleText}
                aria-pressed={Boolean(isStart || isEnd || inRange)}
                className={`h-10 p-1 rounded-lg border text-xs flex flex-col items-center justify-between transition-all focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] focus-visible:ring-offset-1 ${bgClass} ${
                  day.isToday && !inRange ? 'ring-1 ring-slate-400 font-bold' : ''
                }`}
              >
                <div className="flex items-center justify-between w-full px-0.5">
                  <span className="text-xxs font-semibold leading-none">{day.dayNumber}</span>
                  {!day.isPast && statusDot}
                </div>
                <span className="text-[9px] leading-none opacity-80 scale-90">
                  {day.isPast
                    ? 'Passé'
                    : day.isUnavailable
                    ? 'Occupé'
                    : 'Dispo'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Légende visuelle */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-xxs text-slate-600">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-300 inline-block" />
            <span>Jour disponible</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-100 border border-rose-300 inline-block" />
            <span className="font-medium text-rose-700">Jour indisponible / réservé</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 border border-blue-700 inline-block" />
            <span>Sélection</span>
          </div>
        </div>

        <span className="text-slate-400 italic">
          Cliquez sur une date de début puis une date de fin
        </span>
      </div>

      {/* Synthèse immédiate de la sélection */}
      {startDate && (
        <div
          className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            periodAnalysis.hasConflict
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {periodAnalysis.hasConflict ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span className="truncate">
              Période : <strong>{startDate}</strong> au{' '}
              <strong>{effectiveEnd}</strong> ({periodAnalysis.totalDays} jour(s))
            </span>
          </div>

          <div>
            {periodAnalysis.hasConflict ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xxs font-bold bg-rose-200 text-rose-800 border border-rose-300">
                Période indisponible ({periodAnalysis.conflictingDates.length} jour(s) bloqué(s))
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xxs font-bold bg-emerald-200 text-emerald-800 border border-emerald-300">
                Période entièrement disponible
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

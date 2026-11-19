'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import { Card, CardContent } from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { formatCentimesToEuros } from '@/src/frontend/utils/format';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ArrowLeft,
  Receipt,
  RotateCcw,
  Loader2,
} from 'lucide-react';

interface PayfipStatusData {
  idOp: string;
  statut: 'INITIALISE' | 'CONFIRME' | 'REFUSE' | 'ANNULE';
  resultatCode: string | null;
  montantCentimes: number;
  invoiceId: string;
  invoiceReference: string;
  invoiceStatut: string;
  paymentId: string | null;
  completedAt: string | null;
}

function PayfipReturnContent() {
  const searchParams = useSearchParams();
  const idOpParam = searchParams.get('idop') || searchParams.get('idOp');
  const resultatParam = searchParams.get('resultat') || searchParams.get('res');

  const [loading, setLoading] = useState<boolean>(() => Boolean(idOpParam));
  const [error, setError] = useState<string | null>(() =>
    !idOpParam ? "Identifiant d'opération PayFiP manquant." : null
  );
  const [statusData, setStatusData] = useState<PayfipStatusData | null>(null);

  useEffect(() => {
    if (!idOpParam) {
      return;
    }

    let isMounted = true;

    async function fetchStatus() {
      try {
        const res = await fetch(
          `/api/payments/payfip/status?idOp=${encodeURIComponent(idOpParam!)}`
        );
        const data = await res.json();
        if (!isMounted) return;

        if (!res.ok || !data.success) {
          setError(
            data.message ||
              "Impossible de récupérer l'état de la transaction PayFiP."
          );
        } else {
          setStatusData(data.data);
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors de la vérification du paiement.';
        setError(msg);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchStatus();

    return () => {
      isMounted = false;
    };
  }, [idOpParam]);

  return (
    <div className="max-w-2xl mx-auto py-10 px-4 sm:px-6">
      <Card className="border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-6 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl border border-blue-200/60">
              <Receipt className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Paiement sécurisé PayFiP (DGFiP)
              </h1>
              <p className="text-xs text-slate-500">
                Direction Générale des Finances Publiques — Télépaiement des collectivités
              </p>
            </div>
          </div>
        </div>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-[var(--theme-primary)]" />
              <p className="text-sm font-medium">
                Vérification du statut de votre paiement en cours...
              </p>
            </div>
          ) : error ? (
            <div className="p-4 bg-red-50/80 border border-red-200 text-red-800 rounded-xl space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <XCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
                <span>Information non vérifiée</span>
              </div>
              <p className="text-xs text-red-700">{error}</p>
              <div className="pt-2">
                <Link href="/mes-reservations">
                  <Button variant="outline" size="sm">
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Retour à mes réservations
                  </Button>
                </Link>
              </div>
            </div>
          ) : statusData?.statut === 'CONFIRME' ? (
            <div className="space-y-6">
              <div className="p-5 bg-emerald-50/80 border border-emerald-200 text-emerald-950 rounded-2xl flex items-start gap-4">
                <CheckCircle2
                  className="w-7 h-7 text-emerald-600 flex-shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-emerald-900">
                    Paiement validé avec succès
                  </h2>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    Votre règlement de{' '}
                    <strong className="font-semibold text-emerald-950">
                      {formatCentimesToEuros(statusData.montantCentimes)} TTC
                    </strong>{' '}
                    pour la facture{' '}
                    <span className="font-mono font-semibold">
                      {statusData.invoiceReference}
                    </span>{' '}
                    a été confirmé par le serveur PayFiP. Votre facture est désormais réglée.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-slate-400 block text-xxs font-medium uppercase tracking-wider">
                    Référence facture
                  </span>
                  <span className="font-mono font-semibold text-slate-800">
                    {statusData.invoiceReference}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xxs font-medium uppercase tracking-wider">
                    Identifiant transaction PayFiP
                  </span>
                  <span className="font-mono font-semibold text-slate-800">
                    {statusData.idOp}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Link href="/mes-reservations">
                  <Button className="cursor-pointer">
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Retour à mes réservations
                  </Button>
                </Link>
              </div>
            </div>
          ) : statusData?.statut === 'ANNULE' ? (
            <div className="space-y-6">
              <div className="p-5 bg-amber-50/80 border border-amber-200 text-amber-950 rounded-2xl flex items-start gap-4">
                <AlertTriangle
                  className="w-7 h-7 text-amber-600 flex-shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-amber-900">
                    Paiement annulé
                  </h2>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    La transaction a été interrompue à votre demande. Votre compte n&apos;a
                    pas été débité. La facture{' '}
                    <span className="font-mono font-semibold">
                      {statusData.invoiceReference}
                    </span>{' '}
                    demeure en attente de règlement et vous pouvez renouveler le paiement à tout
                    moment.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Link href="/mes-reservations">
                  <Button className="cursor-pointer">
                    <RotateCcw className="w-4 h-4 mr-2" />
                    Retenter le paiement sur mes réservations
                  </Button>
                </Link>
              </div>
            </div>
          ) : statusData?.statut === 'REFUSE' ? (
            <div className="space-y-6">
              <div className="p-5 bg-red-50/80 border border-red-200 text-red-950 rounded-2xl flex items-start gap-4">
                <XCircle
                  className="w-7 h-7 text-red-600 flex-shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-red-900">
                    Paiement refusé par l&apos;établissement bancaire
                  </h2>
                  <p className="text-xs text-red-800 leading-relaxed">
                    La transaction de télépaiement pour la facture{' '}
                    <span className="font-mono font-semibold">
                      {statusData.invoiceReference}
                    </span>{' '}
                    n&apos;a pas pu être autorisée. Aucun débit n&apos;a été effectué. Vous pouvez
                    renouveler votre tentative avec un autre moyen de règlement.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Link href="/mes-reservations">
                  <Button className="cursor-pointer">
                    <RotateCcw className="w-4 h-4 mr-2" />
                    Retenter le paiement
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="p-5 bg-blue-50/80 border border-blue-200 text-blue-950 rounded-2xl flex items-start gap-4">
                <Clock
                  className="w-7 h-7 text-blue-600 flex-shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-blue-900">
                    Paiement en cours de notification
                  </h2>
                  <p className="text-xs text-blue-800 leading-relaxed">
                    Votre transaction est en cours de transmission sécurisée avec le serveur
                    bancaire de la DGFiP. Dès réception de l&apos;accusé de règlement, votre facture
                    sera automatiquement mise à jour.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <Link href="/mes-reservations">
                  <Button className="cursor-pointer">
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Retour à mes réservations
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function PayfipReturnPage() {
  return (
    <PublicLayout>
      <Suspense
        fallback={
          <div className="py-20 flex justify-center text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        }
      >
        <PayfipReturnContent />
      </Suspense>
    </PublicLayout>
  );
}

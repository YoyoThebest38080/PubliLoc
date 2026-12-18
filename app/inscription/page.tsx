'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/src/ui/layout/PublicLayout';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/src/ui/components/Card';
import { Button } from '@/src/ui/components/Button';
import { Input } from '@/src/ui/components/Input';
import { RadioGroup } from '@/src/ui/components/RadioGroup';
import { Checkbox } from '@/src/ui/components/Checkbox';
import { useToast } from '@/src/ui/components/Toast';
import { useCommuneConfig, formatShortCommuneName } from '@/src/ui/commune/CommuneConfigProvider';
import { Upload, ArrowRight, UserPlus } from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const toast = useToast();
  const { commune } = useCommuneConfig();
  const shortCommuneName = formatShortCommuneName(commune.nomCommune);
  const sampleAddressPlaceholder = commune.codePostal
    ? `Ex: 8 Rue de la République, ${commune.codePostal} ${shortCommuneName}`
    : `Ex: 8 Rue de la République, ${shortCommuneName}`;
  const sampleProofFilename = commune.codePostal
    ? `Justificatif_domicile_${commune.codePostal}.pdf`
    : 'Justificatif_domicile.pdf';

  const [accountType, setAccountType] = useState('particulier');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [associationName, setAssociationName] = useState('');
  const [rnaNumber, setRnaNumber] = useState('');
  const [hasUploadedDoc, setHasUploadedDoc] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptTerms) {
      toast.error('Veuillez accepter le règlement intérieur communal pour continuer.');
      return;
    }

    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      toast.success(
        'Compte créé avec succès !',
        `Votre compte demandeur a été activé. Vous bénéficiez des tarifs résidents (${commune.nomCommune}).`,
      );
      router.push('/mon-compte');
    }, 800);
  };

  return (
    <PublicLayout
      breadcrumbs={[
        { label: 'Création de compte demandeur', href: '/inscription', isCurrent: true },
      ]}
      containerClassName="max-w-2xl mx-auto px-4 py-10"
    >
      <div className="space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[var(--theme-primary-light)] text-[var(--theme-primary)] flex items-center justify-center mx-auto shadow-2xs">
            <UserPlus className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Créer un compte demandeur PubliLoc
          </h1>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            La création de compte vous permet de réserver les salles communales au tarif résident ou
            associatif.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Profil du demandeur</CardTitle>
            <CardDescription>
              Sélectionnez votre situation auprès de {commune.nomCommune}.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Profile Type */}
              <RadioGroup
                name="accountType"
                label="Vous êtes :"
                orientation="horizontal"
                value={accountType}
                onChange={setAccountType}
                options={[
                  {
                    value: 'particulier',
                    label: 'Particulier résident',
                    description: `Habitant de ${shortCommuneName}`,
                  },
                  {
                    value: 'association',
                    label: 'Association loi 1901',
                    description: 'Siège ou activités locales',
                  },
                  {
                    value: 'entreprise',
                    label: 'Entreprise / Professionnel',
                    description: 'Séminaire, formation',
                  },
                ]}
              />

              {/* Conditional Association fields */}
              {accountType === 'association' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <Input
                    label="Nom officiel de l'association"
                    placeholder="Ex: Association Sportive Locale"
                    isRequired
                    value={associationName}
                    onChange={e => setAssociationName(e.target.value)}
                  />
                  <Input
                    label="Numéro RNA / SIREN"
                    placeholder="Ex: W012345678"
                    isRequired
                    value={rnaNumber}
                    onChange={e => setRnaNumber(e.target.value)}
                  />
                </div>
              )}

              {/* Contact info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Nom complet du représentant"
                  placeholder="Ex: Marie LAURENT"
                  isRequired
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                />
                <Input
                  label="Téléphone de contact"
                  placeholder="06 00 00 00 00"
                  type="tel"
                  isRequired
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Adresse courriel"
                  placeholder="nom@domaine.fr"
                  type="email"
                  isRequired
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                />
                <Input
                  label="Adresse postale complète"
                  placeholder={sampleAddressPlaceholder}
                  isRequired
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                />
              </div>

              {/* Proof upload block */}
              <div className="space-y-2">
                <span
                  id="label-justificatif"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Justificatif de domicile ou d&apos;attachement local (moins de 3 mois)
                </span>
                <div
                  role="button"
                  tabIndex={0}
                  aria-labelledby="label-justificatif"
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setHasUploadedDoc(true);
                      toast.info('Document simulé ajouté', sampleProofFilename);
                    }
                  }}
                  onClick={() => {
                    setHasUploadedDoc(true);
                    toast.info('Document simulé ajouté', sampleProofFilename);
                  }}
                  className={`p-6 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--theme-ring,var(--theme-primary))] ${
                    hasUploadedDoc
                      ? 'border-emerald-400 bg-emerald-50/50 text-emerald-900'
                      : 'border-slate-300 hover:border-[var(--theme-primary)] bg-slate-50/50'
                  }`}
                >
                  <Upload className="w-6 h-6 text-slate-400 mb-2" aria-hidden="true" />
                  <p className="text-xs font-semibold text-slate-800">
                    {hasUploadedDoc
                      ? 'Document sélectionné : Facture_EDF_2026.pdf (142 Ko)'
                      : 'Cliquez pour téléverser votre justificatif'}
                  </p>
                  <p className="text-xxs text-slate-400 mt-0.5">
                    Formats acceptés : PDF, JPG, PNG (Max 5 Mo)
                  </p>
                </div>
              </div>

              {/* Terms checkbox */}
              <div className="pt-2">
                <Checkbox
                  id="accept-terms"
                  label={
                    <span>
                      J&apos;ai pris connaissance et j&apos;accepte le{' '}
                      <Link
                        href="/reglement-interieur"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--theme-primary)] underline font-semibold"
                      >
                        règlement général d&apos;utilisation des salles communales
                      </Link>{' '}
                      ({commune.nomCommune}).
                    </span>
                  }
                  checked={acceptTerms}
                  onChange={e => setAcceptTerms(e.target.checked)}
                />
              </div>

              <Button
                type="submit"
                className="w-full"
                isLoading={isLoading}
                rightIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
              >
                Créer mon compte demandeur
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-slate-500">
          Vous possédez déjà un compte ?{' '}
          <Link href="/connexion" className="font-bold text-[var(--theme-primary)] hover:underline">
            Se connecter
          </Link>
        </p>
      </div>
    </PublicLayout>
  );
}

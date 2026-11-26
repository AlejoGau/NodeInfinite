import type { BusinessProfile } from '@nodeinfinite/contracts';
import { Loader2 } from 'lucide-react';
import { Suspense, lazy, useState } from 'react';

import { ToastProvider } from '../components/ui/toast';
import { localProfileRepository } from '../features/onboarding/profile-repository';
import { t } from '../i18n/t';

// Cada pantalla se carga cuando hace falta: el cuestionario no descarga el lienzo ni el asistente.
const OnboardingFlow = lazy(() =>
  import('../features/onboarding/OnboardingFlow').then((module) => ({ default: module.OnboardingFlow })),
);
const HomeScreen = lazy(() => import('../features/home/HomeScreen').then((module) => ({ default: module.HomeScreen })));

/**
 * Flujo de entrada: cuestionario inicial y después el inicio.
 * En el producto final primero va el registro; por ahora no hay cuentas (todo queda en este navegador).
 */
export function App() {
  const [profile, setProfile] = useState<BusinessProfile | null>(() => localProfileRepository.load());

  const completeOnboarding = (completed: BusinessProfile) => {
    localProfileRepository.save(completed);
    setProfile(completed);
  };

  return (
    <ToastProvider>
      <Suspense fallback={<FullScreenLoader />}>
        {profile ? <HomeScreen profile={profile} /> : <OnboardingFlow onComplete={completeOnboarding} />}
      </Suspense>
    </ToastProvider>
  );
}

function FullScreenLoader() {
  return (
    <div role="status" className="grid min-h-dvh place-items-center bg-background text-muted-foreground">
      <span className="flex items-center gap-2">
        <Loader2 aria-hidden="true" size={18} className="animate-spin" />
        {t('app.loading')}
      </span>
    </div>
  );
}

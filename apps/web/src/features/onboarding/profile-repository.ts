import { businessProfileSchema, type BusinessProfile } from '@nodeinfinite/contracts';

import { readJson, writeJson } from '../../shared/local-storage';

/**
 * Por ahora no hay registro ni backend: el perfil vive en este navegador.
 * Cuando exista la cuenta, esta interfaz se implementa contra la API sin cambiar a quien la usa.
 */
export interface ProfileRepository {
  load(): BusinessProfile | null;
  save(profile: BusinessProfile): boolean;
}

const PROFILE_KEY = 'nodeinfinite.profile.v1';

export const localProfileRepository: ProfileRepository = {
  load: () => readJson(PROFILE_KEY, businessProfileSchema),
  save: (profile) => writeJson(PROFILE_KEY, profile),
};

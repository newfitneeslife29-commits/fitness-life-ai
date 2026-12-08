import { t } from '../i18n';
import type { CardFooter } from './shareCards';
import { SITE_URL } from './supabase';

// Where people who see a shared card can get the app.
export const DOWNLOAD_URL = `${SITE_URL}descargar.html`;

// The invitation printed on every share card.
export const cardFooter = (): CardFooter => ({ cta: t('share.cta'), stores: t('share.stores') });

// The text that goes with a shared image (where the app allows text).
export const shareMessage = (title: string) => `${title ? `${title} · ` : ''}${t('share.cta')}: ${DOWNLOAD_URL}`;

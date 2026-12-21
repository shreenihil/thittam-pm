/**
 * Lightweight typed i18n dictionary & locale resolver.
 * Ready for enterprise multi-language rollout without heavy runtime dependencies.
 */

export type SupportedLocale = 'en' | 'ta';

const MESSAGES: Record<SupportedLocale, Record<string, string>> = {
  en: {
    'app.title': 'Thittam — Project Management System',
    'common.skipToContent': 'Skip to main content',
    'common.unauthorized': 'Unauthorized',
    'common.forbidden': 'Forbidden',
    'common.loading': 'Loading...',
    'auth.signIn': 'Sign In',
    'auth.resetPassword': 'Reset Password',
    'nav.dashboard': 'Dashboard',
    'nav.projects': 'Projects',
    'nav.approvals': 'Approval Queue',
    'nav.departments': 'Departments',
    'nav.users': 'Users',
    'nav.workload': 'Workload',
    'nav.activityLog': 'Activity Log',
  },
  ta: {
    'app.title': 'திட்டம் — திட்ட மேலாண்மை அமைப்பு',
    'common.skipToContent': 'முதன்மை உள்ளடக்கத்திற்குச் செல்லவும்',
    'common.unauthorized': 'அங்கீகாரமற்றது',
    'common.forbidden': 'அனுமதி மறுக்கப்பட்டது',
    'common.loading': 'ஏற்றப்படுகிறது...',
    'auth.signIn': 'உள்நுழைய',
    'auth.resetPassword': 'கடவுச்சொல்லை மீட்டமைக்கவும்',
    'nav.dashboard': 'டாஷ்போர்டு',
    'nav.projects': 'திட்டங்கள்',
    'nav.approvals': 'ஒப்புதல் வரிசை',
    'nav.departments': 'துறைகள்',
    'nav.users': 'பயனர்கள்',
    'nav.workload': 'பணிச்சுமை',
    'nav.activityLog': 'செயல்பாட்டு பதிவு',
  },
};

export function resolveLocale(acceptLanguage?: string | null): SupportedLocale {
  const configured = (process.env.DEFAULT_LOCALE || 'en').toLowerCase();
  if (acceptLanguage) {
    const first = acceptLanguage.split(',')[0]?.trim().toLowerCase() || '';
    if (first.startsWith('ta')) return 'ta';
    if (first.startsWith('en')) return 'en';
  }
  return configured === 'ta' ? 'ta' : 'en';
}

export function t(key: string, locale: SupportedLocale = 'en'): string {
  return MESSAGES[locale]?.[key] ?? MESSAGES.en[key] ?? key;
}

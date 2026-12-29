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
    'recovery.title': 'Your Recovery Token',
    'recovery.intro': 'This is your account\'s spare key. If you forget your password, this is the only way back in. Anyone who has it can reset your password, so keep it private.',
    'recovery.tipsTitle': 'Where to keep it',
    'recovery.confirmLabel': 'I saved it in a safe place',
    'recovery.missingOnDevice': 'Token not stored on this device. Regenerate to see a new one.',
    'recovery.copiedHint': 'Copied. Clear your clipboard when done (auto-clears in 60s where supported).',
    'recovery.regenerateWarn': 'Old printed or saved copies stop working immediately.',
    'recovery.forgotTitle': 'Reset your password with your Recovery Token',
    'recovery.noTokenLocal': 'Without your passphrase and Recovery Token, your local data cannot be recovered. You can retry, restore an encrypted backup, or erase this profile.',
    'passphrase.step1Title': 'What it is',
    'passphrase.step1Body': 'A passphrase locks your data on this device. It never leaves your device.',
    'passphrase.step2Title': 'Why it matters',
    'passphrase.step2Body': 'We can\'t reset it. If you lose it AND your Recovery Token, your data is gone for good.',
    'passphrase.step3Title': 'How to make one you\'ll remember',
    'passphrase.step3Body': 'Use 4–5 everyday words or a personal sentence (at least 12 characters). Don\'t reuse your login password.',
    'passphrase.reminder': 'Still remember your passphrase? Try unlocking to stay sharp.',
    'setupGuide.title': 'Self-Hosting Setup Guide',
    'setupGuide.glossaryServer': 'Server = a computer that stays on',
    'setupGuide.glossaryBackend': 'Backend = where your team\'s data is saved',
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

/**
 * Design tokens: the single source of truth for colours, spacing, corner
 * radius and text styles. Screens and components never hard-code these
 * values, so the whole app's look can be changed from this one file.
 */

export const colors = {
  primary: '#4338CA',
  primaryPressed: '#3730A3',
  primarySoft: '#EEF2FF',
  onPrimary: '#FFFFFF',

  background: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0F5',
  border: '#E2E5EC',
  /** Dims the screen behind a bottom sheet. */
  overlay: 'rgba(17, 24, 39, 0.45)',

  text: '#111827',
  textMuted: '#6B7280',
  placeholder: '#9CA3AF',

  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',

  success: '#15803D',
  successSoft: '#F0FDF4',

  warning: '#B45309',
  warningSoft: '#FFFBEB',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  md: 12,
  lg: 20,
  pill: 999,
} as const;

export const typography = {
  title: { fontSize: 28, fontWeight: '700', color: colors.text, letterSpacing: -0.5 },
  heading: { fontSize: 18, fontWeight: '600', color: colors.text },
  body: { fontSize: 16, color: colors.text },
  bodyMuted: { fontSize: 16, color: colors.textMuted },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  caption: { fontSize: 13, color: colors.textMuted },
} as const;

/** Smallest comfortable tap target, per iOS and Android accessibility guidance. */
export const MIN_TOUCH_SIZE = 48;

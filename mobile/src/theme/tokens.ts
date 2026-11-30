import { Appearance } from 'react-native';

/**
 * Design tokens: the single source of truth for colours, spacing, corner
 * radius and text styles. Screens and components never hard-code these
 * values, so the whole app's look can be changed from this one file.
 */

/** The light look: graphite on near-white, with status colours doing the talking. */
const lightColors = {
  primary: '#1F2937',
  primaryPressed: '#111827',
  primarySoft: '#ECEEF2',
  onPrimary: '#FFFFFF',

  background: '#F5F5F6',
  surface: '#FFFFFF',
  surfaceMuted: '#ECEEF2',
  /** Hairlines and dividers. Decoration only: nothing depends on seeing it. */
  border: '#E2E5EC',
  /** The edge of a field or switch, and shapes that carry meaning. Dark enough to see (3:1). */
  outline: '#808999',
  /** Dims the screen behind a bottom sheet. */
  overlay: 'rgba(17, 24, 39, 0.45)',

  text: '#111827',
  textMuted: '#666C7A',
  placeholder: '#677180',

  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',

  success: '#15803D',
  successSoft: '#E8F6EE',

  warning: '#B45309',
  warningSoft: '#FDF3DC',

  /** Text and lines drawn over the camera picture or the brand band, which are dark in both looks. */
  onImage: '#FFFFFF',
  onImageSoft: 'rgba(255, 255, 255, 0.78)',
  onImageFaint: 'rgba(255, 255, 255, 0.16)',
  /** Behind words laid over the camera picture, so they read on a bright background too. */
  onImageScrim: 'rgba(8, 10, 16, 0.62)',
  /** The brand band's colour where its gradient cannot be drawn. */
  brandBand: '#1F2937',
};

type Palette = Record<keyof typeof lightColors, string>;

/**
 * The dark look. It is designed, not inverted: graphite would vanish on a
 * near-black screen, so here the main colour is a light grey with dark text
 * on it, and surfaces get lighter as they come forward.
 */
const darkColors: Palette = {
  primary: '#E5E7EB',
  primaryPressed: '#C7CBD1',
  primarySoft: '#2A3140',
  onPrimary: '#111827',

  background: '#0D1016',
  surface: '#181D27',
  surfaceMuted: '#222834',
  border: '#343C4D',
  outline: '#6B7385',
  overlay: 'rgba(0, 0, 0, 0.6)',

  text: '#F2F4F8',
  textMuted: '#9AA3B5',
  placeholder: '#7D8597',

  danger: '#F87171',
  dangerSoft: '#3B1A1A',

  success: '#5FD197',
  successSoft: '#173426',

  warning: '#FBBF24',
  warningSoft: '#3A2E12',

  onImage: '#FFFFFF',
  onImageSoft: 'rgba(255, 255, 255, 0.78)',
  onImageFaint: 'rgba(255, 255, 255, 0.16)',
  onImageScrim: 'rgba(8, 10, 16, 0.62)',
  brandBand: '#1A1F2A',
};

/**
 * Which look this run of the app uses. It is read once, when the app starts,
 * because every screen builds its styles once. src/theme/follow-phone.ts
 * restarts the app when the phone has since switched between light and dark.
 */
export const isDarkLook = Appearance.getColorScheme() === 'dark';

export const colors: Palette = isDarkLook ? darkColors : lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  /** Buttons and fields. Half their height, so one-line controls are pill shaped. */
  md: 26,
  /** Cards, sheets and photos. */
  lg: 24,
  pill: 999,
} as const;

/**
 * Plus Jakarta Sans, loaded in app/_layout.tsx. A font loaded this way has
 * one name per weight, so text styles pick a family instead of a fontWeight.
 */
export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
} as const;

export const typography = {
  title: { fontSize: 28, fontFamily: fonts.bold, color: colors.text, letterSpacing: -0.5 },
  heading: { fontSize: 18, fontFamily: fonts.semibold, color: colors.text },
  body: { fontSize: 16, fontFamily: fonts.regular, color: colors.text },
  bodyMuted: { fontSize: 16, fontFamily: fonts.regular, color: colors.textMuted },
  label: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  caption: { fontSize: 13, fontFamily: fonts.regular, color: colors.textMuted },
} as const;

/**
 * How a raised panel separates from the background. In the light look it
 * floats on a soft shadow. Shadows cannot be seen on a dark screen, so the
 * dark look uses a thin border instead.
 */
export const raised = isDarkLook
  ? ({ borderWidth: 1, borderColor: colors.border } as const)
  : ({ boxShadow: '0 1px 2px rgba(17, 24, 39, 0.06), 0 8px 20px rgba(17, 24, 39, 0.10)' } as const);

/** The colour band behind the sign-in and sign-up header. */
export const brandGradient = isDarkLook
  ? 'linear-gradient(150deg, #2A3140, #0D1016)'
  : 'linear-gradient(150deg, #374151, #0B0F19)';

/** Used by every navigator: no built-in header, and the app's own background while screens change. */
export const screenOptions = { headerShown: false, contentStyle: { backgroundColor: colors.background } } as const;

/** Smallest comfortable tap target, per iOS and Android accessibility guidance. */
export const MIN_TOUCH_SIZE = 48;

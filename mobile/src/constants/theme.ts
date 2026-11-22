export const colors = {
  background: '#F4F6FB',
  surface: '#FFFFFF',
  navy: '#14284A',
  navySoft: '#263B61',
  navyMuted: '#64708A',
  red: '#E4002B',
  neonRed: '#F20D3A',
  redSoft: '#FFE7EC',
  text: '#14284A',
  textMuted: '#6B728B',
  textOnDark: '#F8FAFF',
  border: '#E3E8F2',
  success: '#2F7D4C',
  successSoft: '#E5F2EB',
  warning: '#F5A524',
  warningSoft: '#FFF6E6',
  danger: '#B42318',
  overlay: 'rgba(20, 40, 74, 0.55)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 26,
  pill: 999,
} as const;

export const fonts = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export const shadow = {
  card: {
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
  },
  glow: {
    shadowColor: colors.neonRed,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 22,
    elevation: 8,
  },
} as const;

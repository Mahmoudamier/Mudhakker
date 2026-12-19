import type {
  AnimationStyle,
  FontFamily,
  FontWeight,
  NotificationAppearance,
  PositionId,
  PresetId,
  TextAlign,
  WidgetAppearance,
} from './types';

export const FONT_FAMILIES: FontFamily[] = ['IBM Plex Sans Arabic', 'Alexandria', 'Tajawal'];
export const FONT_WEIGHTS: FontWeight[] = [400, 500, 700];

export const ANIMATION_OPTIONS: { value: AnimationStyle; label: string }[] = [
  { value: 'slide', label: 'انزلاق' },
  { value: 'fade', label: 'تلاشٍ' },
  { value: 'scale', label: 'تكبير' },
  { value: 'none', label: 'بدون حركة' },
];

export const TEXT_ALIGN_OPTIONS: { value: TextAlign; label: string }[] = [
  { value: 'right', label: 'يمين' },
  { value: 'center', label: 'وسط' },
  { value: 'left', label: 'يسار' },
];

export const POSITION_OPTIONS: { value: PositionId; label: string }[] = [
  { value: 'top-right', label: 'أعلى اليمين' },
  { value: 'top-left', label: 'أعلى اليسار' },
  { value: 'bottom-right', label: 'أسفل اليمين' },
  { value: 'bottom-left', label: 'أسفل اليسار' },
  { value: 'custom', label: 'موضع مخصص' },
];

export const INTERVAL_PRESETS = [5, 10, 15, 30, 60] as const;
export const ROTATION_PRESETS = [15, 30, 60, 120, 300] as const;

export const NOTIFICATION_RANGES = {
  backgroundOpacity: { min: 45, max: 100, step: 1 },
  cornerRadius: { min: 8, max: 36, step: 1 },
  fontSize: { min: 14, max: 32, step: 1 },
  width: { min: 300, max: 560, step: 10 },
  padding: { min: 14, max: 40, step: 1 },
  shadowIntensity: { min: 0, max: 100, step: 1 },
} as const;

export const WIDGET_RANGES = {
  borderWidth: { min: 0, max: 3, step: 1 },
  backgroundOpacity: { min: 35, max: 100, step: 1 },
  cornerRadius: { min: 8, max: 40, step: 1 },
  fontSize: { min: 12, max: 30, step: 1 },
  width: { min: 240, max: 480, step: 10 },
  height: { min: 140, max: 420, step: 10 },
  padding: { min: 12, max: 36, step: 1 },
  shadowIntensity: { min: 0, max: 100, step: 1 },
} as const;

export interface AppearancePreset<A> {
  id: PresetId;
  label: string;
  description: string;
  appearance: A;
}

const NOTIFICATION_BASE: Omit<NotificationAppearance, 'presetId' | 'backgroundColor' | 'textColor' | 'accentColor' | 'borderColor'> = {
  backgroundOpacity: 92,
  cornerRadius: 20,
  fontFamily: 'IBM Plex Sans Arabic',
  fontSize: 19,
  fontWeight: 500,
  width: 400,
  padding: 22,
  shadowIntensity: 55,
  animation: 'slide',
  showCategory: true,
  showSource: true,
  showBrand: true,
  showClose: true,
};

const WIDGET_BASE: Omit<
  WidgetAppearance,
  'presetId' | 'backgroundColor' | 'textColor' | 'accentColor' | 'borderColor'
> = {
  borderWidth: 1,
  backgroundOpacity: 88,
  cornerRadius: 20,
  fontFamily: 'IBM Plex Sans Arabic',
  fontSize: 17,
  fontWeight: 500,
  textAlign: 'center',
  width: 320,
  height: 200,
  padding: 20,
  shadowIntensity: 50,
};

export const NOTIFICATION_PRESETS: AppearancePreset<NotificationAppearance>[] = [
  {
    id: 'midnight',
    label: 'منتصف الليل',
    description: 'كحلي عميق بلمسة ذهبية',
    appearance: {
      ...NOTIFICATION_BASE,
      presetId: 'midnight',
      backgroundColor: '#101828',
      textColor: '#F3EFE4',
      accentColor: '#D6B673',
      borderColor: '#2C3A55',
    },
  },
  {
    id: 'minimal',
    label: 'بسيط',
    description: 'رمادي داكن هادئ بلا زخرفة لونية',
    appearance: {
      ...NOTIFICATION_BASE,
      presetId: 'minimal',
      backgroundColor: '#1B1C1F',
      textColor: '#F2F2F0',
      accentColor: '#C9CCD0',
      borderColor: '#34363B',
      animation: 'fade',
      showBrand: false,
      cornerRadius: 16,
    },
  },
  {
    id: 'olive',
    label: 'زيتوني',
    description: 'هوية مُذَكِّر الأساسية',
    appearance: {
      ...NOTIFICATION_BASE,
      presetId: 'olive',
      backgroundColor: '#20231B',
      textColor: '#F1F1EC',
      accentColor: '#A3A77A',
      borderColor: '#3B3F2E',
    },
  },
  {
    id: 'warm',
    label: 'دافئ',
    description: 'بني دافئ وعنبر هادئ',
    appearance: {
      ...NOTIFICATION_BASE,
      presetId: 'warm',
      backgroundColor: '#2B2119',
      textColor: '#F6ECDF',
      accentColor: '#D9A05B',
      borderColor: '#4C3B2B',
      animation: 'scale',
    },
  },
];

export const WIDGET_PRESETS: AppearancePreset<WidgetAppearance>[] = [
  {
    id: 'midnight',
    label: 'منتصف الليل',
    description: 'كحلي عميق بلمسة ذهبية',
    appearance: {
      ...WIDGET_BASE,
      presetId: 'midnight',
      backgroundColor: '#101828',
      textColor: '#F3EFE4',
      accentColor: '#D6B673',
      borderColor: '#2C3A55',
    },
  },
  {
    id: 'minimal',
    label: 'بسيط',
    description: 'رمادي داكن بحد أدنى من التفاصيل',
    appearance: {
      ...WIDGET_BASE,
      presetId: 'minimal',
      backgroundColor: '#1B1C1F',
      textColor: '#F2F2F0',
      accentColor: '#C9CCD0',
      borderColor: '#34363B',
      textAlign: 'right',
      cornerRadius: 16,
      padding: 18,
    },
  },
  {
    id: 'olive',
    label: 'زيتوني',
    description: 'هوية مُذَكِّر الأساسية',
    appearance: {
      ...WIDGET_BASE,
      presetId: 'olive',
      backgroundColor: '#20231B',
      textColor: '#F1F1EC',
      accentColor: '#A3A77A',
      borderColor: '#3B3F2E',
    },
  },
  {
    id: 'warm',
    label: 'دافئ',
    description: 'بني دافئ وعنبر هادئ',
    appearance: {
      ...WIDGET_BASE,
      presetId: 'warm',
      backgroundColor: '#2B2119',
      textColor: '#F6ECDF',
      accentColor: '#D9A05B',
      borderColor: '#4C3B2B',
    },
  },
];

export const DEFAULT_NOTIFICATION_PRESET_ID: PresetId = 'olive';
export const DEFAULT_WIDGET_PRESET_ID: PresetId = 'olive';

export function getNotificationPreset(id: PresetId | 'custom'): NotificationAppearance {
  const found = NOTIFICATION_PRESETS.find((p) => p.id === id) ?? NOTIFICATION_PRESETS[2];
  return { ...found.appearance };
}

export function getWidgetPreset(id: PresetId | 'custom'): WidgetAppearance {
  const found = WIDGET_PRESETS.find((p) => p.id === id) ?? WIDGET_PRESETS[2];
  return { ...found.appearance };
}

export const DEFAULT_NOTIFICATION_APPEARANCE: NotificationAppearance = getNotificationPreset(DEFAULT_NOTIFICATION_PRESET_ID);
export const DEFAULT_WIDGET_APPEARANCE: WidgetAppearance = getWidgetPreset(DEFAULT_WIDGET_PRESET_ID);

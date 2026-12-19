import type { CategoryId, DhikrKind, WidgetItemType } from './types';

export type CategoryPolicy = 'anytime' | 'window' | 'never';

export interface CategoryDef {
  id: CategoryId;
  label: string;
  shortLabel: string;
  description: string;
  policy: CategoryPolicy;
  windowKey?: 'morning' | 'evening';
}

export const CATEGORIES: CategoryDef[] = [
  {
    id: 'general',
    label: 'أذكار مطلقة',
    shortLabel: 'مطلقة',
    description: 'أذكار تُقال في أي وقت، وتظهر في دور الإشعارات على مدار اليوم.',
    policy: 'anytime',
  },
  {
    id: 'morning',
    label: 'أذكار الصباح',
    shortLabel: 'الصباح',
    description: 'أذكار تُقال في الصباح، ولا تظهر في الإشعارات إلا ضمن نطاقها الزمني.',
    policy: 'window',
    windowKey: 'morning',
  },
  {
    id: 'evening',
    label: 'أذكار المساء',
    shortLabel: 'المساء',
    description: 'أذكار تُقال في المساء، ولا تظهر في الإشعارات إلا ضمن نطاقها الزمني.',
    policy: 'window',
    windowKey: 'evening',
  },
  {
    id: 'after-prayer',
    label: 'أذكار بعد الصلاة',
    shortLabel: 'بعد الصلاة',
    description: 'أذكار مرتبطة بأداء الصلاة؛ لا تُدرج في الإشعارات الدورية.',
    policy: 'never',
  },
  {
    id: 'istighfar',
    label: 'الاستغفار',
    shortLabel: 'الاستغفار',
    description: 'صيغ الاستغفار الثابتة عن النبي ﷺ.',
    policy: 'anytime',
  },
  {
    id: 'salawat',
    label: 'الصلاة على النبي ﷺ',
    shortLabel: 'الصلاة على النبي',
    description: 'صيغ الصلاة على النبي ﷺ الثابتة.',
    policy: 'anytime',
  },
  {
    id: 'tasbih',
    label: 'التسبيح والتحميد والتكبير',
    shortLabel: 'التسبيح والتحميد',
    description: 'أذكار التسبيح والتحميد والتكبير والتهليل.',
    policy: 'anytime',
  },
  {
    id: 'personal',
    label: 'تذكيرات شخصية',
    shortLabel: 'شخصية',
    description: 'محتوى من إنشائك، يُعرض كتذكير شخصي ولا يُنسب إلى السنة النبوية.',
    policy: 'anytime',
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryDef> = CATEGORIES.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<CategoryId, CategoryDef>,
);

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export const NOTIFIABLE_CATEGORY_IDS: CategoryId[] = CATEGORIES.filter(
  (c) => c.policy !== 'never',
).map((c) => c.id);

export const KIND_LABELS: Record<DhikrKind, string> = {
  quran: 'قرآن كريم',
  prophetic: 'ذكر نبوي',
  general: 'ذكر عام',
  personal: 'تذكير شخصي',
};

export const KIND_DESCRIPTIONS: Record<DhikrKind, string> = {
  quran: 'نص قرآني كما ورد في المصحف.',
  prophetic: 'ذكر ثابت عن النبي ﷺ مع بيان المصدر.',
  general: 'صيغة ذكر عامة ليست نصًا قرآنيًا ولا حديثًا محددًا.',
  personal: 'محتوى من إنشاء المستخدم، وليس ذكرًا مأثورًا.',
};

export const WIDGET_TYPE_LABELS: Record<WidgetItemType, string> = {
  dhikr: 'ذكر',
  verse: 'آية قرآنية',
  quote: 'اقتباس',
  reminder: 'تذكير شخصي',
  note: 'ملاحظة',
};

export const WIDGET_TYPE_DESCRIPTIONS: Record<WidgetItemType, string> = {
  dhikr: 'ذكر أو دعاء تختاره لعرضه على الويدجت.',
  verse: 'آية من القرآن الكريم مع السورة ورقم الآية في المصدر.',
  quote: 'اقتباس أو حكمة؛ اذكر قائله أو مصدره إن أردت.',
  reminder: 'جملة قصيرة تذكّرك بشيء يهمّك.',
  note: 'ملاحظة حرة قصيرة.',
};

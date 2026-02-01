export interface DemoDentist {
  name: string;
  email: string;
  licenseNumber: string;
  specialization: string;
  phone: string;
  bio: string;
  commissionRate: number;
}

export const DEMO_DENTISTS: DemoDentist[] = [
  {
    name: 'د. خالد المنصور',
    email: 'khalid.mansour@demo.com',
    licenseNumber: 'SA-DEN-2015-001',
    specialization: 'طب الأسنان العام',
    phone: '+966550123456',
    bio: 'طبيب أسنان عام بخبرة أكثر من 10 سنوات في مختلف علاجات الأسنان',
    commissionRate: 40,
  },
  {
    name: 'د. ليلى إبراهيم',
    email: 'layla.ibrahim@demo.com',
    licenseNumber: 'SA-DEN-2017-042',
    specialization: 'تقويم الأسنان',
    phone: '+966551234567',
    bio: 'أخصائية تقويم أسنان متخصصة في تقويم الأسنان الشفاف والتقليدي',
    commissionRate: 45,
  },
  {
    name: 'د. يوسف ناصر',
    email: 'youssef.nasser@demo.com',
    licenseNumber: 'SA-DEN-2012-088',
    specialization: 'علاج جذور الأسنان',
    phone: '+966552345678',
    bio: 'استشاري علاج جذور وعصب الأسنان بخبرة واسعة في الحالات المعقدة',
    commissionRate: 50,
  },
  {
    name: 'د. نور محمود',
    email: 'noor.mahmoud@demo.com',
    licenseNumber: 'SA-DEN-2019-156',
    specialization: 'طب أسنان الأطفال',
    phone: '+966553456789',
    bio: 'طبيبة أسنان أطفال متخصصة في التعامل مع الأطفال وذوي الاحتياجات الخاصة',
    commissionRate: 35,
  },
];

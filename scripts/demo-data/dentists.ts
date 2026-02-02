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
    name: 'د. باسم الخطيب',
    email: 'basem.khatib@demo.com',
    licenseNumber: 'SY-DEN-2015-001',
    specialization: 'طب الأسنان العام',
    phone: '+963991234567',
    bio: 'طبيب أسنان عام بخبرة أكثر من 10 سنوات في مختلف علاجات الأسنان',
    commissionRate: 40,
  },
  {
    name: 'د. رنا حداد',
    email: 'rana.haddad@demo.com',
    licenseNumber: 'SY-DEN-2017-042',
    specialization: 'تقويم الأسنان',
    phone: '+963992345678',
    bio: 'أخصائية تقويم أسنان متخصصة في تقويم الأسنان الشفاف والتقليدي',
    commissionRate: 45,
  },
  {
    name: 'د. مازن شاهين',
    email: 'mazen.shaheen@demo.com',
    licenseNumber: 'SY-DEN-2012-088',
    specialization: 'علاج جذور الأسنان',
    phone: '+963993456789',
    bio: 'استشاري علاج جذور وعصب الأسنان بخبرة واسعة في الحالات المعقدة',
    commissionRate: 50,
  },
  {
    name: 'د. سحر نصر',
    email: 'sahar.nasr@demo.com',
    licenseNumber: 'SY-DEN-2019-156',
    specialization: 'طب أسنان الأطفال',
    phone: '+963994567890',
    bio: 'طبيبة أسنان أطفال متخصصة في التعامل مع الأطفال وذوي الاحتياجات الخاصة',
    commissionRate: 35,
  },
];

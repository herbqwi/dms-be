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
    name: 'د. خالد نصار',
    email: 'khalid.nassar@demo.com',
    licenseNumber: 'PS-DEN-2015-001',
    specialization: 'طب الأسنان العام',
    phone: '+970595012345',
    bio: 'طبيب أسنان عام بخبرة أكثر من 10 سنوات في مختلف علاجات الأسنان',
    commissionRate: 40,
  },
  {
    name: 'د. ليلى شاهين',
    email: 'layla.shaheen@demo.com',
    licenseNumber: 'PS-DEN-2017-042',
    specialization: 'تقويم الأسنان',
    phone: '+970595123456',
    bio: 'أخصائية تقويم أسنان متخصصة في تقويم الأسنان الشفاف والتقليدي',
    commissionRate: 45,
  },
  {
    name: 'د. يوسف حمدان',
    email: 'youssef.hamdan@demo.com',
    licenseNumber: 'PS-DEN-2012-088',
    specialization: 'علاج جذور الأسنان',
    phone: '+970595234567',
    bio: 'استشاري علاج جذور وعصب الأسنان بخبرة واسعة في الحالات المعقدة',
    commissionRate: 50,
  },
  {
    name: 'د. نور كنعان',
    email: 'noor.kanaan@demo.com',
    licenseNumber: 'PS-DEN-2019-156',
    specialization: 'طب أسنان الأطفال',
    phone: '+970595345678',
    bio: 'طبيبة أسنان أطفال متخصصة في التعامل مع الأطفال وذوي الاحتياجات الخاصة',
    commissionRate: 35,
  },
];

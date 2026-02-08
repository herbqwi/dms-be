export interface DemoDentist {
  name: string;
  email: string;
  licenseNumber: string;
  specialization: string;
  phone: string;
  bio: string;
  commissionRate: number;
  color: string;
}

export const DEMO_DENTISTS: DemoDentist[] = [
  {
    name: 'د. محمد أبو عيشة',
    email: 'mohammad.abuaisheh@demo.com',
    licenseNumber: 'PS-DEN-2014-001',
    specialization: 'طب الأسنان العام',
    phone: '+970599100200',
    bio: 'طبيب أسنان عام بخبرة أكثر من 12 سنة في مختلف علاجات الأسنان والتركيبات، خريج جامعة القدس',
    commissionRate: 40,
    color: '#4f46e5',
  },
  {
    name: 'د. ليلى عبد الرحمن',
    email: 'layla.abdelrahman@demo.com',
    licenseNumber: 'PS-DEN-2016-035',
    specialization: 'تقويم الأسنان',
    phone: '+970599200300',
    bio: 'أخصائية تقويم أسنان متخصصة في تقويم الأسنان الشفاف والتقليدي، حاصلة على شهادة البورد الفلسطيني',
    commissionRate: 45,
    color: '#059669',
  },
  {
    name: 'د. أحمد القدسي',
    email: 'ahmad.alqudsi@demo.com',
    licenseNumber: 'PS-DEN-2011-072',
    specialization: 'علاج جذور الأسنان',
    phone: '+970599300400',
    bio: 'استشاري علاج جذور وعصب الأسنان بخبرة واسعة في الحالات المعقدة، خريج جامعة النجاح الوطنية',
    commissionRate: 50,
    color: '#d97706',
  },
  {
    name: 'د. سمر النابلسي',
    email: 'samar.alnabulsi@demo.com',
    licenseNumber: 'PS-DEN-2018-110',
    specialization: 'طب أسنان الأطفال',
    phone: '+970599400500',
    bio: 'طبيبة أسنان أطفال متخصصة في التعامل مع الأطفال وذوي الاحتياجات الخاصة، خريجة جامعة بيرزيت',
    commissionRate: 35,
    color: '#dc2626',
  },
];

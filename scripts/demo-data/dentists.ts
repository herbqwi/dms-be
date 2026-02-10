export interface DemoDentist {
  name: string;
  email: string;
  licenseNumber: string;
  specialization: string;
  phone: string;
  bio: string;
  commissionRate: number;
  color: string;
  role?: 'owner' | 'admin' | 'dentist';
}

export const DEMO_DENTISTS: DemoDentist[] = [
  {
    name: 'د. حمزة حجازي',
    email: 'hamza.hijazi@demo.com',
    licenseNumber: 'PS-DEN-2014-001',
    specialization: 'طب الأسنان العام وزراعة الأسنان',
    phone: '+970599100200',
    bio: 'طبيب أسنان متخصص في زراعة الأسنان والتجميل بخبرة واسعة في مختلف علاجات الأسنان',
    commissionRate: 40,
    color: '#4f46e5',
  },
  {
    name: 'د. سامر ابو سنينة',
    email: 'samer.abusneineh@demo.com',
    licenseNumber: 'PS-DEN-2016-035',
    specialization: 'تجميل الأسنان',
    phone: '+970599200300',
    bio: 'طبيب أسنان متخصص في تجميل الأسنان والتركيبات التجميلية',
    commissionRate: 45,
    color: '#059669',
  },
  {
    name: 'د. طارق الفاخوري',
    email: 'tariq.alfakhouri@demo.com',
    licenseNumber: 'PS-DEN-2011-072',
    specialization: 'زراعة الأسنان',
    phone: '+970599300400',
    bio: 'استشاري زراعة الأسنان بخبرة واسعة في الحالات المعقدة',
    commissionRate: 50,
    color: '#d97706',
  },
  {
    name: 'عادل ابو شرخ',
    email: 'adel.abusharkh@demo.com',
    licenseNumber: 'PS-DEN-2013-108',
    specialization: 'إدارة العيادات وطب الأسنان العام',
    phone: '+970599444555',
    bio: 'مدير عيادة فرع الخليل مع خبرة في إدارة العمليات السريرية اليومية',
    commissionRate: 35,
    color: '#0ea5e9',
    role: 'admin',
  },
  {
    name: 'د. ليث الرجبي',
    email: 'laith.rajabi@demo.com',
    licenseNumber: 'PS-DEN-2018-119',
    specialization: 'طب الأسنان العام',
    phone: '+970599666777',
    bio: 'طبيب أسنان يركز على العلاجات الوقائية والترميمية',
    commissionRate: 42,
    color: '#7c3aed',
    role: 'dentist',
  },
];

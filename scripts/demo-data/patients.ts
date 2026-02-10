export interface DemoPatient {
  firstName: string;
  lastName: string;
  gender: 'male' | 'female';
  dateOfBirth: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  notes?: string;
  allergyKeys?: DemoAllergyKey[];
}

export type DemoAllergyKey =
  | 'penicillin'
  | 'latex'
  | 'local_anesthetic'
  | 'cephalosporin'
  | 'chlorhexidine'
  | 'ibuprofen'
  | 'seasonal_pollen'
  | 'dust_mite';

export interface DemoAllergy {
  key: DemoAllergyKey;
  name: string;
  description: string;
  dangerLevel: 'danger' | 'normal';
}

export const DEMO_ALLERGIES: DemoAllergy[] = [
  {
    key: 'penicillin',
    name: 'حساسية البنسلين',
    description: 'تفاعل تحسسي شديد عند استخدام المضادات الحيوية من عائلة البنسلين',
    dangerLevel: 'danger',
  },
  {
    key: 'latex',
    name: 'حساسية اللاتكس',
    description: 'حساسية من القفازات أو الأدوات الطبية المحتوية على اللاتكس',
    dangerLevel: 'danger',
  },
  {
    key: 'local_anesthetic',
    name: 'حساسية التخدير الموضعي',
    description: 'حساسية محتملة تجاه بعض مواد التخدير الموضعي المستخدمة في العيادة',
    dangerLevel: 'danger',
  },
  {
    key: 'cephalosporin',
    name: 'حساسية السيفالوسبورين',
    description: 'تفاعل تحسسي تجاه المضادات الحيوية من عائلة السيفالوسبورين',
    dangerLevel: 'danger',
  },
  {
    key: 'chlorhexidine',
    name: 'حساسية الكلورهكسيدين',
    description: 'تحسس من مطهرات الفم والجلد التي تحتوي على الكلورهكسيدين',
    dangerLevel: 'danger',
  },
  {
    key: 'ibuprofen',
    name: 'حساسية الإيبوبروفين',
    description: 'تفاعل تحسسي عند تناول مسكنات من فئة مضادات الالتهاب غير الستيرويدية',
    dangerLevel: 'normal',
  },
  {
    key: 'seasonal_pollen',
    name: 'حساسية موسمية (حبوب اللقاح)',
    description: 'أعراض تحسسية موسمية مثل العطاس واحتقان الأنف',
    dangerLevel: 'normal',
  },
  {
    key: 'dust_mite',
    name: 'حساسية عث الغبار',
    description: 'تحسس من عث الغبار يسبب أعراض تنفسية متكررة',
    dangerLevel: 'normal',
  },
];

export const DEMO_PATIENTS: DemoPatient[] = [
  {
    firstName: 'يوسف',
    lastName: 'حمدان',
    gender: 'male',
    dateOfBirth: '1985-03-15',
    phone: '+970599111222',
    email: 'yousef.hamdan@demo.com',
    address: 'شارع الإرسال',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
    allergyKeys: ['seasonal_pollen'],
  },
  {
    firstName: 'آلاء',
    lastName: 'طوقان',
    gender: 'female',
    dateOfBirth: '1990-07-22',
    phone: '+970599222333',
    email: 'alaa.touqan@demo.com',
    address: 'حي رفيديا',
    city: 'نابلس',
    state: 'نابلس',
    country: 'فلسطين',
    allergyKeys: ['latex'],
  },
  {
    firstName: 'خالد',
    lastName: 'التميمي',
    gender: 'male',
    dateOfBirth: '1978-11-08',
    phone: '+970599333444',
    address: 'باب الزاوية',
    city: 'الخليل',
    state: 'الخليل',
    country: 'فلسطين',
  },
  {
    firstName: 'نسرين',
    lastName: 'البرغوثي',
    gender: 'female',
    dateOfBirth: '1995-02-14',
    phone: '+970599444555',
    email: 'nisreen.barghouti@demo.com',
    address: 'المنارة',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
  },
  {
    firstName: 'سامي',
    lastName: 'عوض',
    gender: 'male',
    dateOfBirth: '1982-09-30',
    phone: '+970599555666',
    address: 'شارع النجمة',
    city: 'بيت لحم',
    state: 'بيت لحم',
    country: 'فلسطين',
  },
  {
    firstName: 'رنيم',
    lastName: 'الشيخ',
    gender: 'female',
    dateOfBirth: '1988-05-18',
    phone: '+970599666777',
    email: 'raneem.sheikh@demo.com',
    address: 'حي الطيرة',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
  },
  {
    firstName: 'عماد',
    lastName: 'جرار',
    gender: 'male',
    dateOfBirth: '1975-12-03',
    phone: '+970599777888',
    address: 'شارع فيصل',
    city: 'جنين',
    state: 'جنين',
    country: 'فلسطين',
    notes: 'مريض سكري - يحتاج عناية خاصة',
    allergyKeys: ['penicillin'],
  },
  {
    firstName: 'لينا',
    lastName: 'الناطور',
    gender: 'female',
    dateOfBirth: '1992-08-25',
    phone: '+970599888999',
    email: 'lina.natour@demo.com',
    address: 'شارع الكندي',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
  },
  {
    firstName: 'فادي',
    lastName: 'أبو ربيع',
    gender: 'male',
    dateOfBirth: '1980-04-12',
    phone: '+970599901234',
    address: 'شارع سفيان',
    city: 'نابلس',
    state: 'نابلس',
    country: 'فلسطين',
  },
  {
    firstName: 'تالا',
    lastName: 'مسعد',
    gender: 'female',
    dateOfBirth: '1998-01-07',
    phone: '+970598012345',
    email: 'tala.masaad@demo.com',
    address: 'حي المصيون',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
  },
  {
    firstName: 'ياسر',
    lastName: 'الخطيب',
    gender: 'male',
    dateOfBirth: '1987-06-20',
    phone: '+970598123456',
    email: 'yasser.khatib@demo.com',
    address: 'حي عين سارة',
    city: 'الخليل',
    state: 'الخليل',
    country: 'فلسطين',
  },
  {
    firstName: 'ميس',
    lastName: 'زيادة',
    gender: 'female',
    dateOfBirth: '1983-10-15',
    phone: '+970598234567',
    email: 'mais.ziadeh@demo.com',
    address: 'شارع القدس',
    city: 'طولكرم',
    state: 'طولكرم',
    country: 'فلسطين',
  },
  {
    firstName: 'حسام',
    lastName: 'شاهين',
    gender: 'male',
    dateOfBirth: '1970-03-28',
    phone: '+970598345678',
    address: 'شارع غرناطة',
    city: 'نابلس',
    state: 'نابلس',
    country: 'فلسطين',
    notes: 'ضغط دم مرتفع',
    allergyKeys: ['local_anesthetic', 'ibuprofen'],
  },
  {
    firstName: 'جنى',
    lastName: 'دعيبس',
    gender: 'female',
    dateOfBirth: '1993-11-11',
    phone: '+970598456789',
    email: 'jana.duaibes@demo.com',
    address: 'البلدة القديمة',
    city: 'بيت لحم',
    state: 'بيت لحم',
    country: 'فلسطين',
    allergyKeys: ['chlorhexidine'],
  },
  {
    firstName: 'كرم',
    lastName: 'قطامش',
    gender: 'male',
    dateOfBirth: '1986-07-04',
    phone: '+970598567890',
    address: 'حي دير غبار',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
  },
  {
    firstName: 'سوسن',
    lastName: 'حنانيا',
    gender: 'female',
    dateOfBirth: '1991-02-28',
    phone: '+970598678901',
    email: 'sawsan.hanania@demo.com',
    address: 'شارع بيت جالا',
    city: 'بيت لحم',
    state: 'بيت لحم',
    country: 'فلسطين',
  },
  {
    firstName: 'طارق',
    lastName: 'حمدالله',
    gender: 'male',
    dateOfBirth: '1979-09-16',
    phone: '+970598789012',
    address: 'حي رأس العين',
    city: 'نابلس',
    state: 'نابلس',
    country: 'فلسطين',
    allergyKeys: ['dust_mite'],
  },
  {
    firstName: 'دعاء',
    lastName: 'صبيحات',
    gender: 'female',
    dateOfBirth: '1996-04-22',
    phone: '+970598890123',
    email: 'doaa.subeihat@demo.com',
    address: 'حي البالوع',
    city: 'الخليل',
    state: 'الخليل',
    country: 'فلسطين',
    allergyKeys: ['cephalosporin'],
  },
  {
    firstName: 'أنس',
    lastName: 'عبيدات',
    gender: 'male',
    dateOfBirth: '1984-12-09',
    phone: '+970598901234',
    address: 'شارع تونس',
    city: 'جنين',
    state: 'جنين',
    country: 'فلسطين',
  },
  {
    firstName: 'رنا',
    lastName: 'أبو غزالة',
    gender: 'female',
    dateOfBirth: '1989-08-01',
    phone: '+970597012345',
    email: 'rana.abugazaleh@demo.com',
    address: 'شارع الاستقلال',
    city: 'رام الله',
    state: 'رام الله والبيرة',
    country: 'فلسطين',
  },
];

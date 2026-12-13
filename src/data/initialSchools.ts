import type { School } from '../types/school.ts';

const INITIAL_TIMESTAMP = '2026-10-12T08:00:00.000Z';

function inferStage(name: string): string {
  if (name.includes('اعدادية')) return 'إعدادية';
  if (name.includes('ثانوية')) return 'ثانوية';
  if (name.includes('متوسطة')) return 'متوسطة';
  if (name.includes('روضة')) return 'رياض أطفال';
  if (name.includes('التعليم المسرع')) return 'تعليم مسرع';
  return 'ابتدائية';
}

function inferGender(name: string): string {
  if (name.includes('للبنات')) return 'بنات';
  if (name.includes('للبنين')) return 'بنين';
  if (name.includes('المختلطة')) return 'مختلطة';
  return 'غير محدد';
}

const RAW_OFFICIAL_SCHOOLS = [
  { id: '1', serial: 1, name: 'الانفال الابتدائية للبنين', lat: '31.12845649446562', lng: '45.867111485871625', principal: 'علي جاسم خنفوس', neighborhood: 'حي ام البنين', phone: '07803163141' },
  { id: '2', serial: 2, name: 'مدرسة القطيف الابتدائية للبنين', lat: '31.1139057611808', lng: '45.88708110014114', principal: 'غالب كاظم كاطع', neighborhood: 'حي السراي', phone: '07806819680' },
  { id: '3', serial: 3, name: 'اعدادية البطحاء للبنين', lat: '31.115703342624062', lng: '45.888621396713255', principal: 'عبد الهادي طريمة', neighborhood: 'حي السراي', phone: '07826883131' },
  { id: '4', serial: 4, name: 'متوسطة البطحاء للبنين', lat: '31.115703342624062', lng: '45.888621396713255', principal: 'احمد فهد فنفون', neighborhood: 'حي السراي', phone: '07807965587' },
  { id: '5', serial: 5, name: 'مدرسة المواجه ابتدائية للبنات', lat: '31.11628905992835', lng: '45.887126493308195', principal: 'جنان عبد الرضا رويل', neighborhood: 'حي السراي', phone: '07812443424' },
  { id: '6', serial: 6, name: 'اعدادية البطحاء للبنات', lat: '31.118151396682663', lng: '45.884125275834855', principal: 'فليحة حسن بريج', neighborhood: 'حي السراي', phone: '07816194176' },
  { id: '7', serial: 7, name: 'متوسطة البطحاء للبنات', lat: '31.118151396682663', lng: '45.884125275834855', principal: 'هيام فيصل جاسم', neighborhood: 'حي السراي', phone: '07805651557' },
  { id: '8', serial: 8, name: 'علي حمزة المسائية', lat: '31.115703342624062', lng: '45.888621396713255', principal: 'حيدر سعد طمطوم', neighborhood: 'حي السراي', phone: '07807993011' },
  { id: '9', serial: 9, name: 'البطحاء الابتدائية للبنين', lat: '31.11798544291793', lng: '45.88510006124447', principal: 'احمد جباري نجم', neighborhood: 'حي السراي', phone: '07821661420' },
  { id: '10', serial: 10, name: 'مدرسة البطحاء الابتدائية للبنات', lat: '31.11628905992835', lng: '45.887126493308195', principal: 'شريفة محسن كاظم', neighborhood: 'حي السراي', phone: '07805194661' },
  { id: '11', serial: 11, name: 'مدرسة الهاشمية للبنات', lat: '31.125368471866054', lng: '45.870942662812425', principal: 'هنادي حسن عليوي', neighborhood: 'حي ام البنين', phone: '07822747049' },
  { id: '12', serial: 12, name: 'مدرسة القيم النبيلة للبنات', lat: '31.125368471866054', lng: '45.870942662812425', principal: 'انتظار علي عبد الحسين', neighborhood: 'حي ام البنين', phone: '07827519200' },
  { id: '13', serial: 13, name: 'متوسطة النهوض للبنين', lat: '31.123799111193396', lng: '45.87081628008043', principal: 'احمد طالب محمد', neighborhood: 'حي ام البنين', phone: '07804473879' },
  { id: '14', serial: 14, name: 'مدرسة الانفال الابتدائية للبنات', lat: '31.12845649446562', lng: '45.867111485871625', principal: 'جنان محسن مزيعل', neighborhood: 'حي ام البنين', phone: '07831193353' },
  { id: '15', serial: 15, name: 'مدرسة فضائل المعرفة', lat: '31.124311824030215', lng: '45.86999014421619', principal: 'احمد عطية عواد', neighborhood: 'حي ام البنين', phone: '07815269726' },
  { id: '16', serial: 16, name: 'مدرسة اجيال المستقبل', lat: '31.12293346905649', lng: '45.86545455151348', principal: 'غانم هايف فرحان', neighborhood: 'حي ام البنين', phone: '07825594392' },
  { id: '17', serial: 17, name: 'مدرسة الروضتين الابتدائية', lat: '31.118685556331087', lng: '45.87521884516631', principal: 'اجواد نذير ابراهيم', neighborhood: 'حي العسكري', phone: '07832352220' },
  { id: '18', serial: 18, name: 'روضة اطفال الزيتون', lat: '31.11874509591438', lng: '45.87628766836939', principal: 'ميعاد صاحب مكطوف', neighborhood: 'حي العسكري', phone: '078043347615' },
  { id: '19', serial: 19, name: 'مدرسة بردى الابتدائية للبنين', lat: '31.124311824030215', lng: '45.86986705415066', principal: 'ناصر كصاب ناصر', neighborhood: 'حي ام البنين', phone: '07810982299' },
  { id: '20', serial: 20, name: 'مدرسة بردى الابتدائية للبنات', lat: '31.12480195853201', lng: '45.87044253940324', principal: 'كريمة محمد ثامر', neighborhood: 'حي ام البنين', phone: '07810982299' },
  { id: '21', serial: 21, name: 'شهداء البطحاء ابتدائية', lat: '31.11798544291793', lng: '45.88510006124447', principal: 'ازهر كاظم سنيد', neighborhood: 'حي السراي', phone: '07805717545' },
  { id: '22', serial: 22, name: 'مدرسة شيخ البطحاء', lat: '31.118685556331087', lng: '45.87521884516631', principal: 'مريم جخيري جوين', neighborhood: 'حي العسكري', phone: '07816100957' },
  { id: '23', serial: 23, name: 'مدرسة الشفاعة الابتدائية للبنات', lat: '31.12480195853201', lng: '45.87044253940324', principal: 'زهرة حريز حيوان', neighborhood: 'حي ام البنين', phone: '07816187929' },
  { id: '24', serial: 24, name: 'مدرسة الريادة الابتدائية المختلطة', lat: '31.11365541297515', lng: '45.891218215989504', principal: 'احمد محمد جاسم', neighborhood: 'حي الزهراء', phone: '07831564322' },
  { id: '25', serial: 25, name: 'مدرسة الاعلى الابتدائية للبنات', lat: '31.122304924978554', lng: '45.86973372236133', principal: 'هدية خلوي سعود', neighborhood: 'حي ام البنين', phone: '07803907986' },
  { id: '26', serial: 26, name: 'التعليم المسرع للبنات', lat: '31.122304924978554', lng: '45.86973372236133', principal: 'الاء جبار عطية', neighborhood: 'حي ام البنين', phone: '07818426331' },
  { id: '27', serial: 27, name: 'التعليم المسرع للبنين', lat: '31.118791083438176', lng: '45.876214271494376', principal: 'ماجد عودة فيصل', neighborhood: 'حي العسكري', phone: '07838871922' },
  { id: '28', serial: 28, name: 'اعدادية الطور للبنين', lat: '31.12213184578122', lng: '45.863775248616754', principal: 'حيدر عبد الله مندب', neighborhood: 'حي ام البنين', phone: '07827250125' },
];

export const INITIAL_SCHOOLS: School[] = RAW_OFFICIAL_SCHOOLS.map((item) => ({
  id: `sch-${item.id.padStart(2, '0')}`,
  serial: item.serial,
  name: item.name,
  stage: inferStage(item.name),
  gender: inferGender(item.name),
  neighborhood: item.neighborhood,
  coordinates: `${item.lat}, ${item.lng}`,
  phone: item.phone,
  principal: item.principal,
  zone: '',
  fat: '',
  status: 'pending',
  notes: '',
  updatedAt: INITIAL_TIMESTAMP,
}));

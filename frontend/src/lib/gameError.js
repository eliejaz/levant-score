// Local rules and the API currently return the same English validation messages.
const arabic={
  'Enter a score':'أدخل نتيجة كل لاعب. أدخل صفرًا إذا لم يسجّل نقاطًا.',
  'Score is outside the supported range':'أدخل نتيجة بين ‎-9999 و9999.',
  'Tarneeb bids must be from 7 to 13':'طلب الطرنيب يجب أن يكون بين ٧ و١٣.',
  '400 bids must be between 2 and 13':'الطلب في لعبة ٤٠٠ يجب أن يكون بين ٢ و١٣.',
  'Tricks must be from 0 to 13':'عدد الأكلات من ٠ إلى ١٣.',
  'Cards left must be between 0 and 13':'عدد الأوراق المتبقية من ٠ إلى ١٣.',
  'A Leekha hand must distribute exactly 36 points':'وزّع ٣٦ نقطة بالضبط.',
  'A shown-Leekha hand must distribute exactly 36 base points':'وزّع ٣٦ نقطة أساسية بالضبط قبل المضاعفات.',
  'A player must receive the base value of every open Leekha card they captured':'أضف القيمة الأساسية لكل ورقة مكشوفة إلى نقاط من أخذها.',
  'At least one player must finish the hand with 0 points':'يجب أن ينهي لاعب واحد على الأقل التوزيعة بصفر.',
  'Hand penalties must be between 0 and 300':'أدخل قيمة الورق المتبقي بين ٠ و٣٠٠.',
  'Choose exactly one player who finished their cards first':'اختر لاعبًا واحدًا أنهى أوراقه أولًا.',
  'Choose who went out first':'اختر من أنهى أوراقه أولًا.',
  'Remaining-card value must be between 0 and 140':'قيمة الورق المتبقي من ٠ إلى ١٤٠.',
  'Every opponent must have a remaining-card penalty':'أدخل قيمة الورق أو عدد الجوكر لكل خصم.',
  'Quatorze uses at most 2 Jokers in total':'يمكن توزيع ورقتي جوكر كحد أقصى.',
  'The four queens must all be assigned':'وزّع البنات الأربع.',
  'The 13 diamonds must all be assigned':'وزّع أوراق الديناري الـ١٣.',
  'The 13 tricks must all be assigned':'وزّع الأكلات الـ١٣.',
  'Use each Trex finish position exactly once':'استخدم كل مرتبة مرة واحدة فقط.',
  'That contract has already been played in all four kingdoms':'تمّ لعب هذا العقد في الممالك الأربع.',
  'Lebanese Basra has exactly 13 special-card points per hand':'وزّع ١٣ نقطة ورق في الباصرة.',
  'Only one side can receive the 3-point card majority':'فريق واحد فقط يحصل على نقاط أكثرية الورق.',
  'Basra count is invalid':'أدخل عدد الباصرات من ٠ إلى ٥٢.',
  'Belote card points must total 162 before bonuses':'مجموع نقاط الورق ١٦٢ قبل الإعلانات.',
  'Belote bonuses must be from 0 to 500':'قيمة الإعلانات من ٠ إلى ٥٠٠.',
  'Browser storage is full. Export or delete a game and try again.':'مساحة التخزين ممتلئة. نزّل نسخة احتياطية من صفحة الألعاب وحرّر مساحة ثم أعد المحاولة.',
  'Unable to reach the server':'تعذّر الاتصال بالخادم. تحقق من اتصالك وحاول مجددًا.',
  'This change would end the game before a later round. Undo the later rounds first.':'هذا التعديل ينهي اللعبة قبل جولة لاحقة. تراجع عن الجولات اللاحقة أولًا.',
  'Finish or delete the current game before reopening this one.':'أنهِ اللعبة الجارية قبل إعادة فتح هذه اللعبة.',
  'Finish or delete the current game before starting a rematch.':'أنهِ اللعبة الجارية قبل بدء مباراة جديدة.',
}
export function gameError(message,ar){
  if(!ar||!message)return message
  if(arabic[message])return arabic[message]
  if(message.startsWith('The game changed'))return 'تغيّرت اللعبة. حدّث الصفحة لمراجعة آخر النتائج.'
  if(message.includes('King of Hearts'))return 'عيّن ملك القلوب للاعب واحد فقط.'
  if(message.startsWith('Enter '))return 'أكمل خانات النقاط الفارغة. أدخل صفرًا عند الحاجة.'
  const minimum=message.match(/must (?:bid|total) at least (\d+)/)
  if(minimum)return 'الحد الأدنى للطلب هو '+minimum[1]+'.'
  const range=message.match(/from 0 to (\d+)/)
  if(range)return 'أدخل قيمة من ٠ إلى '+range[1]+'.'
  return 'تعذّر إكمال العملية. '+message
}

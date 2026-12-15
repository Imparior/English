/* English Trainer mockup: demo data shaped like docs/ARCHITECTURE.md (Construction, Example, Attempt, Recording, Session).
   Invented sample values for the mockup only. */
window.DEMO = (function () {
  const C = [
    { id: 'used-to', pattern: ['used to', '+ V'], meaningRu: 'раньше делал, а теперь нет', unit: 3, stage: 5, next: 'чт', due: false,
      explainRu: 'Привычка или состояние в прошлом, которых больше нет. Только о прошлом: в настоящем — usually.',
      ruPitfall: 'По-русски тянет сказать «I was used to run» — это другая конструкция (привык).',
      confusedWith: ['be-used-to'], errors: 4 },
    { id: 'be-used-to', pattern: ['be used to', '+ V-ing'], meaningRu: 'привык к чему-то', unit: 6, stage: 3, next: 'сегодня', due: true, errors: 6, confusedWith: ['used-to'] },
    { id: 'pp-exp', pattern: ['have', '+ V3'], meaningRu: 'опыт: делал когда-нибудь', unit: 2, stage: 6, next: '23 дек', errors: 1 },
    { id: 'rather', pattern: ["I'd rather", '+ V'], meaningRu: 'я бы лучше / предпочёл бы', unit: 4, stage: 4, next: 'завтра', errors: 2 },
    { id: 'mind', pattern: ['would you mind', '+ V-ing'], meaningRu: 'вежливая просьба: не могли бы вы', unit: 5, stage: 7, next: '2 янв', errors: 0 },
    { id: 'worth', pattern: ["it's worth", '+ V-ing'], meaningRu: 'стоит (сделать)', unit: 5, stage: 4, next: 'сегодня', due: true, errors: 3 },
    { id: 'get-adj', pattern: ['get', '+ adj'], meaningRu: 'становиться (уставать, холодать)', unit: 1, stage: 8, next: '14 янв', errors: 0 },
    { id: 'there-is', pattern: ['there is / are', ''], meaningRu: 'есть, находится', unit: 1, stage: 8, next: '9 янв', errors: 0 },
    { id: 'had-better', pattern: ['had better', '+ V'], meaningRu: 'лучше бы (совет, предупреждение)', unit: 4, stage: 2, next: 'сегодня', due: true, errors: 2 },
    { id: 'if-were', pattern: ['If I were you,', "I'd + V"], meaningRu: 'на твоём месте я бы', unit: 7, stage: 1, next: 'новая', errors: 0 },
    { id: 'end-up', pattern: ['end up', '+ V-ing'], meaningRu: 'в итоге (сделать)', unit: 8, stage: 3, next: 'завтра', errors: 1 },
    { id: 'supposed', pattern: ['be supposed to', '+ V'], meaningRu: 'должен (по плану, по правилам)', unit: 6, stage: 2, next: 'сегодня', due: true, errors: 5 },
  ];
  const units = { 1: 'Основа', 2: 'Опыт и результат', 3: 'Привычки в прошлом', 4: 'Выбор и совет', 5: 'Просьбы и оценка', 6: 'Ожидания', 7: 'Условия', 8: 'Итоги и истории' };
  const stages = ['Значение', 'Узнаю', 'Слышу', 'С подсказкой', 'Сам', 'Другая тема', 'В разговоре', 'Отложенная проверка'];
  const modes = {
    a: { key: 'A', name: 'Понимание', icon: 'eye', track: 'read' },
    b: { key: 'B', name: 'Перевод на английский', icon: 'swap', track: 'produce' },
    c: { key: 'C', name: 'Конструкция', icon: 'blocks', track: 'produce' },
    d: { key: 'D', name: 'Трансформация', icon: 'refresh', track: 'produce' },
    e: { key: 'E', name: 'Аудирование', icon: 'ear', track: 'listen' },
    f: { key: 'F', name: 'Шэдоуинг', icon: 'speak', track: 'speak' },
    g: { key: 'G', name: 'Быстрый ответ', icon: 'bolt', track: 'speak' },
    h: { key: 'H', name: 'Свободная речь', icon: 'chat', track: 'speak' },
  };
  // planner time shares scaled from the 30 min sample (review 4, new 5, listening 5, production 5, shadowing 4, free voice 5, wrap-up 2)
  const share = [['Повторение', 'redo', 4, 'карточек', 14], ['Новое', 'plus', 5, 'конструкции', 2], ['Слух', 'ear', 5], ['Письменно', 'pen', 5], ['Шэдоуинг', 'speak', 4], ['Свободная речь', 'chat', 5], ['Разбор ошибок', 'target', 2]];
  // pitch contours (semitones re the speaker's median), null = unvoiced
  const refF0 = [null, 2, 3, 4, 3.5, 2, 1, 0, -1, null, null, 5, 7, 8, 6, 3, 1, -1, -2, null, null, null, 1, 2, 2.5, 2, 1, 0, -2, -3, -4, -5, null, null, 4, 6, 9, 11, 12, null];
  const youF0 = [null, null, 1, 2, 2, 1.5, 1, 0, 0, -1, null, null, 3, 4, 4, 3, 1, 0, -1, -1, null, null, null, 0.5, 1, 1, 0.5, 0, -1, -2, -2.5, -3, null, null, null, 1, 2, 3, 2.5, null];
  const sessions = [
    { day: 'Пн, 15 дек', time: '08:12', min: 20, tasks: 18, clean: 13, today: true },
    { day: 'Вс, 14 дек', time: '10:40', min: 31, tasks: 26, clean: 19 },
    { day: 'Сб, 13 дек', time: '09:05', min: 10, tasks: 9, clean: 7 },
    { day: 'Пт, 12 дек', time: '21:30', min: 20, tasks: 17, clean: 11 },
    { day: 'Чт, 11 дек', time: '07:55', min: 20, tasks: 19, clean: 14 },
    { day: 'Ср, 10 дек', time: '22:10', min: 5, tasks: 5, clean: 4 },
    { day: 'Вт, 9 дек', time: '08:30', min: 60, tasks: 47, clean: 33 },
  ];
  const recordings = [
    { id: 'r1', when: 'Сегодня 08:24', task: 'Шэдоуинг · would you mind', dur: '0:04', size: '62 КБ', mode: 'F' },
    { id: 'r2', when: 'Сегодня 08:27', task: 'Свободная речь · работа', dur: '1:52', size: '1,7 МБ', mode: 'H' },
    { id: 'r3', when: 'Вчера 10:51', task: 'Быстрый ответ · used to', dur: '0:09', size: '140 КБ', mode: 'G' },
    { id: 'r4', when: 'Сб, 13 дек 09:12', task: 'Запись без задания', dur: '0:31', size: '480 КБ', mode: '—' },
  ];
  const tags = [['article', 'Артикль'], ['tense', 'Время'], ['order', 'Порядок слов'], ['prep', 'Предлог'], ['form', 'Форма глагола'], ['word', 'Слово'], ['typo', 'Опечатка']];
  return { C, units, stages, modes, share, refF0, youF0, sessions, recordings, tags };
})();

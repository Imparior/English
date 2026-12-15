// Tiny seed pack for tests ONLY. The real 30-day content is authored in a later stage against the same schema.
import type { ContentPack } from '../types';

export const seedPack: ContentPack = {
  constructions: [
    {
      id: 'be-going-to', pattern: 'be going to + V', meaningRu: 'планы и намерения на будущее',
      explainRu: 'Говорим о том, что уже решили сделать, или о том, что вот-вот случится.',
      ruPitfall: 'Пропускают be: "I going to call".', confusedWith: ['will-future'], unit: 1, prereq: [], tags: ['future'],
    },
    {
      id: 'will-future', pattern: 'will + V', meaningRu: 'решение в момент речи, обещание, прогноз',
      explainRu: 'Решение принято сейчас, в момент разговора, или это обещание.',
      ruPitfall: 'Путают с be going to для заранее принятых планов.', confusedWith: ['be-going-to'], unit: 1, prereq: [], tags: ['future'],
    },
    {
      id: 'present-perfect', pattern: 'have/has + V3', meaningRu: 'результат в настоящем, опыт',
      explainRu: 'Связывает прошлое с настоящим: результат виден сейчас или опыт уже есть.',
      ruPitfall: 'Используют с конкретным временем: "I have seen him yesterday".', confusedWith: [], unit: 2, prereq: ['be-going-to'], tags: ['perfect'],
    },
  ],
  examples: [
    {
      id: 'ex-bgt-1', constructionIds: ['be-going-to'], en: "I'm going to call my boss tomorrow.", ru: 'Завтра я позвоню своему начальнику.',
      altEn: ['I am going to call my boss tomorrow.', "Tomorrow I'm going to call my boss."],
      blocks: [{ en: "I'm going to call", ru: 'я собираюсь позвонить' }, { en: 'my boss', ru: 'своему начальнику' }, { en: 'tomorrow.', ru: 'завтра' }],
      topic: 'work', difficulty: 1,
    },
    {
      id: 'ex-bgt-2', constructionIds: ['be-going-to'], en: "It's going to rain this afternoon.", ru: 'Днём будет дождь.',
      altEn: ['It is going to rain this afternoon.'],
      blocks: [{ en: "It's going to rain", ru: 'будет дождь' }, { en: 'this afternoon.', ru: 'сегодня днём' }],
      topic: 'daily', difficulty: 2,
    },
    {
      id: 'ex-bgt-3', constructionIds: ['be-going-to'], en: "We aren't going to watch the game tonight.", ru: 'Мы не собираемся смотреть игру сегодня вечером.',
      altEn: ["We're not going to watch the game tonight.", 'We are not going to watch the game tonight.'],
      blocks: [{ en: "We aren't going to watch", ru: 'мы не собираемся смотреть' }, { en: 'the game', ru: 'игру' }, { en: 'tonight.', ru: 'сегодня вечером' }],
      topic: 'hobby', difficulty: 3,
    },
    {
      id: 'ex-will-1', constructionIds: ['will-future'], en: "I'll take the red one.", ru: 'Я возьму красный.',
      altEn: ['I will take the red one.'],
      blocks: [{ en: "I'll take", ru: 'я возьму' }, { en: 'the red one.', ru: 'красный' }],
      topic: 'daily', difficulty: 1,
    },
    {
      id: 'ex-will-2', constructionIds: ['will-future'], en: "Don't worry, I'll send the report by five.", ru: 'Не волнуйся, я отправлю отчёт к пяти.',
      altEn: ["Don't worry, I will send the report by five.", 'No worries, I will send the report by five.'],
      blocks: [{ en: "Don't worry,", ru: 'не волнуйся' }, { en: "I'll send", ru: 'я отправлю' }, { en: 'the report', ru: 'отчёт' }, { en: 'by five.', ru: 'к пяти' }],
      topic: 'work', difficulty: 3,
    },
    {
      id: 'ex-pp-1', constructionIds: ['present-perfect'], en: "I've never tried American barbecue.", ru: 'Я никогда не пробовал американское барбекю.',
      altEn: ['I have never tried American barbecue.'],
      blocks: [{ en: "I've never tried", ru: 'я никогда не пробовал' }, { en: 'American barbecue.', ru: 'американское барбекю' }],
      topic: 'usLife', difficulty: 2,
    },
    {
      id: 'ex-pp-2', constructionIds: ['present-perfect'], en: 'She has already finished the project.', ru: 'Она уже закончила проект.',
      altEn: ["She's already finished the project.", 'She has finished the project already.'],
      blocks: [{ en: 'She has already finished', ru: 'она уже закончила' }, { en: 'the project.', ru: 'проект' }],
      topic: 'work', difficulty: 3,
    },
    {
      id: 'ex-pp-3', constructionIds: ['present-perfect', 'be-going-to'], en: "I haven't decided what I'm going to say.", ru: 'Я ещё не решил, что скажу.',
      altEn: ["I have not decided what I'm going to say.", 'I have not decided what I am going to say.'],
      blocks: [{ en: "I haven't decided", ru: 'я ещё не решил' }, { en: "what I'm going to say.", ru: 'что собираюсь сказать' }],
      topic: 'opinion', difficulty: 4,
    },
  ],
  transforms: [
    {
      id: 'tr-bgt-1', constructionIds: ['be-going-to'], base: "She's going to buy a car.",
      steps: [
        { instructionRu: 'Сделайте вопрос.', answers: ['Is she going to buy a car?'], explainRu: 'Be выходит вперёд.' },
        { instructionRu: 'Сделайте отрицание.', answers: ["She isn't going to buy a car.", "She's not going to buy a car.", 'She is not going to buy a car.'], explainRu: 'Not ставится после be.' },
      ],
    },
  ],
  questions: [
    { id: 'q-bgt-1', en: 'What are you going to do this weekend?', sampleAnswers: ["I'm going to visit my friends and watch a movie."], targets: ['be-going-to'] },
  ],
  topics: [
    { id: 'st-pp-1', ru: 'Расскажите о стране, в которой вы уже побывали.', targets: ['present-perfect'] },
  ],
};

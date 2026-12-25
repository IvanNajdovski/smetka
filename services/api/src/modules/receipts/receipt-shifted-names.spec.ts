import { describe, expect, it } from 'vitest';

import { parseReceiptBody } from './receipt-parser.helpers.js';

const H = 'ДДВ БРОЈ: МК4080012526359';
const SEP = '- - - - - - - - - - - - - - -';
const names = (lines: string[]) => parseReceiptBody([H, ...lines, SEP, 'ВКУПЕН ПРОМЕТ   510,00']).lines.map((l) => [l.rawString, l.lineTotal]);

// dm receipt #0303, 2026-10-16
const ITEMS = [
  ['БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН 2-5КГ 28П', 235],
  ['ДМ БИО ПАРЧИЊА ДОМАТ НАТУР 400Г', 65],
  ['БЕБИЛОВЕ ЦУЦЛА НАТУР ГОЛ.1 2П', 145],
  ['ДМ БИО ПРАШОК ЗА ПЕЦИВО 4Х17Г', 65],
];

describe('names wrapped over two lines', () => {
  it('reads the prices beside the second line', () => {
    expect(names(['БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН', '2-5КГ 28П   235,00 Б', 'ДМ БИО ПАРЧИЊА ДОМАТ', 'НАТУР 400Г   65,00 Б',
      'БЕБИЛОВЕ ЦУЦЛА НАТУР', 'ГОЛ.1 2П   145,00 Б', 'ДМ БИО ПРАШОК ЗА ПЕЦИВО', '4Х17Г   65,00 Б'])).toEqual(ITEMS);
  });

  it('puts the names back together when every price was read a line too high', () => {
    expect(names(['БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН   235,00 Б', '2-5КГ 28П', 'ДМ БИО ПАРЧИЊА ДОМАТ   65,00 Б', 'НАТУР 400Г',
      'БЕБИЛОВЕ ЦУЦЛА НАТУР   145,00 Б', 'ГОЛ.1 2П', 'ДМ БИО ПРАШОК ЗА ПЕЦИВО   65,00 Б', '4Х17Г'])).toEqual(ITEMS);
  });

  it('and when only the first prices were', () => {
    expect(names(['БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН   235,00 Б', '2-5КГ 28П', 'ДМ БИО ПАРЧИЊА ДОМАТ', 'НАТУР 400Г   65,00 Б',
      'БЕБИЛОВЕ ЦУЦЛА НАТУР', 'ГОЛ.1 2П   145,00 Б', 'ДМ БИО ПРАШОК ЗА ПЕЦИВО', '4Х17Г   65,00 Б'])).toEqual(ITEMS);
  });

  it('keeps a one-line name among shifted ones', () => {
    expect(names(['БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН   235,00 Б', '2-5КГ 28П', 'ТРАЈНА ТОРБА   35,00 А', 'ДМ БИО ПРАШОК ЗА ПЕЦИВО   65,00 Б', '4Х17Г'])).toEqual([
      ['БЕБИЛОВЕ ПЕЛЕНИ ЊУБОРН 2-5КГ 28П', 235], ['ТРАЈНА ТОРБА', 35], ['ДМ БИО ПРАШОК ЗА ПЕЦИВО 4Х17Г', 65],
    ]);
  });

  it('leaves a name of three lines, and one-line names before a stray line, alone', () => {
    expect(names(['ЛИМОН   30,00 Б', 'БАЛЕА КРЕМА ЗА', 'РАЦЕ СО МАСЛИНОВО', 'МАСЛО 100МЛ   99,00 А'])).toEqual([
      ['ЛИМОН', 30], ['БАЛЕА КРЕМА ЗА РАЦЕ СО МАСЛИНОВО МАСЛО 100МЛ', 99],
    ]);
    expect(names(['ЛИМОН   30,00 Б', 'БАНАНИ   60,00 Б', 'Врaб ПОПУСТ'])).toEqual([['ЛИМОН', 30], ['БАНАНИ', 60]]);
  });
});

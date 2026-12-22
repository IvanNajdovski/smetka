import { expect, test } from 'vitest';
import { combineLines, finishTicks, prepareTrip, snapshot, listIcon } from './list-organizer';
const item = { id: 'food', name: 'Food', qty: 2, checked: false, addedAt: 42 };
const dog = { id: 'dog', items: [item, { ...item, id: 'toy', checked: true }] };
const home = { id: 'home', items: [{ ...item, qty: 3 }] };

test('a trip sums outstanding quantities without editing source lines', () => {
  expect(combineLines([dog, home])).toEqual([{ ...item, qty: 5 }]);
  expect(item.qty).toBe(2);
  expect(snapshot(home).lines).toEqual([{ id: 'food', qty: 3, checked: false, addedAt: 42 }]);
});
test('moving selected products can reopen completed lines on an existing list', () => {
  const { rows, input, invalid } = prepareTrip([dog, home], ['dog'], 'move', ['toy'], '', {}, 'home');
  expect(invalid).toBe(false);
  expect(rows).toEqual([{ ...item, id: 'toy' }]);
  expect(input.sources).toEqual([snapshot(dog)]);
  expect(input.name).toBeUndefined();
  expect(dog.items[1].checked).toBe(true);
});
test('a combined quantity above 99 requires adjustment', () => {
  const lists = [dog, { ...home, items: [{ ...item, qty: 99 }] }];
  const review = (quantities: Record<string, number>) =>
    prepareTrip(lists, ['dog', 'home'], 'trip', [], 'Shop', quantities);
  expect(review({}).invalid).toBe(true);
  expect(review({ food: 99 }).invalid).toBe(false);
  expect(review({ food: 0 }).invalid).toBe(true);
});
test('custom icons take precedence over legacy defaults', () => {
  expect(listIcon({ forKids: true })).toBe('🎒');
  expect(listIcon({ forKids: true, icon: '🐶' })).toBe('🐶');
});

test('finishTicks names the lines a finish ticks: bought, still unticked and unchanged', () => {
  const trip = {
    id: 'trip',
    items: [{ ...item, qty: 5, checked: true }],
    tripSources: [
      { id: 'dog', lines: [{ id: 'food', qty: 2, addedAt: 42 }] },
      { id: 'home', lines: [{ id: 'food', qty: 1, addedAt: 42 }] },
    ],
  };
  // home's line changed quantity since the trip began: the finish leaves it
  expect(finishTicks(trip, [dog, home])).toEqual({ dog: ['food'] });
  expect(finishTicks({ ...trip, items: [{ ...item, checked: false }] }, [dog, home])).toEqual({});
});

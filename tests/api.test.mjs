/** The calls other modules use: ranges, a target check and the map preview. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { pf2eAdapter } from '../scripts/adapters/pf2e.mjs';
import { createApi } from '../scripts/api.mjs';
import { PinManager } from '../scripts/ui/PinManager.mjs';

const actor = { type: 'character', items: [], system: { actions: [], attributes: { reach: { base: 5 } } }, getReach: () => 5 };
const at = feet => ({ id: `foe${feet}`, feet });
const token = { id: 'me', actor, distanceTo: target => target.feet };
const spell = value => ({ type: 'spell', name: 'Spell', uuid: `Item.${value}`, system: { range: { value }, traits: { value: [] } } });
const dagger = { id: 'd1', type: 'melee', name: 'Dagger', uuid: 'Item.dagger', isMelee: true, range: null, system: { traits: { value: ['thrown-10'] } } };

function setup(overrides = {}) {
  const pins = new PinManager({
    userId: 'me',
    build: ({ itemUuid }) => (itemUuid === 'Item.none' ? null : pf2eAdapter.specFor({ actor, item: spell('30 feet') }))
  });
  const api = createApi({ adapter: () => pf2eAdapter, pins: () => pins, units: () => 'ft', resolveToken: () => token, clear: () => true, registerAdapter: () => {}, ...overrides });
  return { api, pins };
}

test('rangeFor: a spell, a skill action by slug, and nothing for what has no range', () => {
  const { api } = setup();
  const range = api.rangeFor({ actor, item: spell('30 feet') });
  assert.deepEqual([range.label, range.max, range.units, range.kind], ['30 ft', 30, 'ft', 'radius']);
  assert.equal(api.rangeFor({ actor, slug: 'demoralize' }).max, 30);
  assert.equal(api.rangeFor({ actor, slug: 'balance' }), null);
  assert.equal(api.rangeFor({ actor, item: spell('') }), null);
  assert.equal(api.rangeFor({}), null);
  // A range it can name but not measure still has its text.
  const far = api.rangeFor({ actor, item: spell('planetary') });
  assert.deepEqual([far.kind, far.max, far.label], ['none', null, 'Range: planetary']);
});

test('rangeFor hands out copies, so a caller cannot change what is drawn', () => {
  const spec = pf2eAdapter.specFor({ actor, item: spell('30 feet') });
  const { api } = setup({ adapter: () => ({ ...pf2eAdapter, specFor: () => spec }) });
  api.rangeFor({ actor, item: spell('30 feet') }).bands[0].max = 999;
  assert.equal(spec.bands[0].max, 30);
});

test('check: in and out of range, and increments with their penalty', () => {
  const { api } = setup();
  const item = spell('30 feet');
  assert.deepEqual(api.check({ token, item, target: at(30) }), { distance: 30, inRange: true, penalty: 0, needs: null, inReach: null, zones: [], label: '30 ft', units: 'ft' });
  assert.equal(api.check({ token, item, target: at(35) }).inRange, false);
  const thrown = api.check({ token, item: dagger, target: at(15) });
  assert.deepEqual([thrown.inRange, thrown.penalty, thrown.inReach], [true, -2, false]);
  assert.equal(api.check({ token, item: dagger, target: at(5) }).inReach, true);
});

test('check: a thrown weapon with 10 ft reach reaches the double diagonal, without a throw penalty', () => {
  const { api } = setup();
  const long = { ...actor, getReach: () => 10 };
  // PF2e measures the double diagonal as 15 ft, or 10 ft for a 10 ft reach.
  const from = { id: 'me', actor: long, distanceTo: (target, { reach } = {}) => (reach === 10 ? target.reachFeet : target.feet) };
  const diagonal = api.check({ token: from, item: dagger, target: { id: 'diagonal', feet: 15, reachFeet: 10 } });
  assert.deepEqual([diagonal.inReach, diagonal.inRange, diagonal.penalty, diagonal.distance], [true, true, 0, 10]);
  const straight = api.check({ token: from, item: dagger, target: { id: 'straight', feet: 15, reachFeet: 15 } });
  assert.deepEqual([straight.inReach, straight.inRange, straight.penalty, straight.distance], [false, true, -2, 15]);
});

test('check: a distance only a boost reaches is named, not called in range', () => {
  const bands = [{ min: 0, max: 30, penalty: 0, tone: 'base', label: '30 ft' }, { min: 30, max: 60, penalty: 0, tone: 'boost', label: 'Reach Spell', mark: 'Reach Spell' }];
  const { api } = setup({ adapter: () => ({ ...pf2eAdapter, specFor: () => ({ kind: 'radius', bands, overlays: [], note: null, itemName: '' }) }) });
  const result = api.check({ token, item: spell('30 feet'), target: at(50) });
  assert.deepEqual([result.inRange, result.needs], [false, 'Reach Spell']);
});

test('check: null when there is nothing to measure', () => {
  const { api } = setup();
  assert.equal(api.check({ token, item: spell('planetary'), target: at(5) }), null);
  assert.equal(api.check({ token, item: spell('30 feet') }), null);
  assert.equal(api.check({ token: { id: 'x', actor }, item: spell('30 feet'), target: at(5) }), null);
});

test('preview shows one item, replaces its own preview, and ends only its own', () => {
  const { api, pins } = setup();
  assert.equal(api.preview({ actor, item: spell('30 feet') }), true);
  assert.equal(pins.all()[0].sourceEl, null);
  assert.equal(api.preview({ actor, item: spell('60 feet') }), true);
  assert.equal(pins.all()[0].itemUuid, 'Item.60 feet');
  assert.equal(api.endPreview(), true);
  assert.equal(pins.size, 0);
  assert.equal(api.endPreview(), false);
  // The player's own Alt preview is left alone.
  pins.preview({ tokenId: 'me', itemUuid: 'Item.bow' });
  assert.equal(api.preview({ actor, item: spell('30 feet') }), false);
  assert.equal(api.endPreview(), false);
  assert.equal(pins.size, 1);
});

test('preview: false without a token, a range, or before Range Finder is ready', () => {
  assert.equal(setup({ resolveToken: () => null }).api.preview({ actor, item: spell('30 feet') }), false);
  assert.equal(setup().api.preview({ actor, item: { ...spell('x'), uuid: 'Item.none' } }), false);
  assert.equal(setup({ pins: () => undefined }).api.preview({ actor, item: spell('30 feet') }), false);
  const early = setup({ adapter: () => undefined }).api;
  assert.deepEqual([early.rangeFor({ actor, item: spell('30 feet') }), early.check({ token, item: spell('30 feet'), target: at(5) })], [null, null]);
});

test('an adapter that throws gives null, not an error in the caller', () => {
  const { api } = setup({ adapter: () => ({ ...pf2eAdapter, specFor: () => { throw new Error('boom'); } }) });
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal(api.rangeFor({ actor, item: spell('30 feet') }), null);
    assert.equal(api.check({ token, item: spell('30 feet'), target: at(5) }), null);
  } finally { console.error = original; }
});
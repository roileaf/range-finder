import assert from 'node:assert/strict';
import test from 'node:test';
import { RangeOverlay } from '../scripts/canvas/RangeOverlay.mjs';
import { TargetBadges } from '../scripts/canvas/TargetBadges.mjs';
import { pf2eAdapter } from '../scripts/adapters/pf2e.mjs';
import { incrementBands, makeSpec, singleBand } from '../scripts/core/spec.mjs';
import { sameSpec } from '../scripts/ui/PinManager.mjs';
import { Container, baseSettings, fakeGeo, fakePIXI } from './fake-pixi.mjs';

const token = { id: 'src', cells: [{ i: 10, j: 10 }], center: { x: 1050, y: 1050 }, x: 1000, y: 1000, w: 100, h: 100 };
const pin = (spec, extra = {}) => ({ key: 'me:src', userId: 'me', tokenId: 'src', itemUuid: 'Item.x', actionIndex: null, spec, shared: false, preview: false, sourceEl: null, ...extra });
const javelin = makeSpec({ kind: 'increments', bands: incrementBands(30), itemName: 'Javelin' });
const reach = makeSpec({ kind: 'reach', bands: singleBand(5, 'reach', 'Reach 5 ft'), itemName: 'Sword' });

test('badges are moved, not rebuilt, while their text holds', () => {
  const { PIXI } = fakePIXI();
  const texts = [];
  const badges = new TargetBadges({ parent: new Container(), PIXI, makeText: text => { texts.push(text); return new Container(); }, settings: () => baseSettings });
  const goblin = { id: 'g', center: { x: 0, y: 0 }, w: 100, h: 100 };
  let distance = 45;
  const entry = { pin: pin(javelin), token, adapter: { ...pf2eAdapter, distance: () => distance }, tint: null, ownerName: null };

  badges.draw([entry], { targets: [goblin], zoom: 1 });
  const plate = badges.container.children[0];
  goblin.center = { x: 500, y: 0 };
  badges.draw([entry], { targets: [goblin], zoom: 1 });
  assert.equal(badges.container.children[0], plate, 'same plate reused');
  assert.equal(plate.destroyed, false);
  assert.equal(texts.length, 1, 'no new text rendered');
  assert.ok(plate.position.x > 400, 'plate follows the target');

  distance = 75;
  badges.draw([entry], { targets: [goblin], zoom: 1 });
  assert.notEqual(badges.container.children[0], plate, 'new text gets a new plate');
  assert.equal(plate.destroyed, true, 'old plate destroyed');

  badges.draw([entry], { targets: [], zoom: 1 });
  assert.equal(badges.container.children.length, 0);
});

test('band labels are reused across redraws instead of re-rendering their text', () => {
  const { PIXI } = fakePIXI();
  const texts = [];
  const o = new RangeOverlay({ parent: new Container(), PIXI, makeText: text => { texts.push(text); return new Container(); }, settings: () => baseSettings, requestFrame: null });
  const entry = { pin: pin(reach), token, adapter: pf2eAdapter, tint: null, ownerName: null };
  o.draw([entry], fakeGeo());
  const rendered = texts.length;
  assert.ok(rendered > 0);
  o.draw([entry], fakeGeo());
  o.draw([entry], fakeGeo());
  assert.equal(texts.length, rendered, 'later draws reuse the label pills');
  o.draw([], fakeGeo());
  assert.equal(o.labels.children.length, 0);
});

test('a rebuilt spec that says the same counts as unchanged', () => {
  const again = makeSpec({ kind: 'increments', bands: incrementBands(30), itemName: 'Javelin' });
  assert.notEqual(again, javelin);
  assert.equal(sameSpec(again, javelin), true);
  assert.equal(sameSpec(makeSpec({ kind: 'increments', bands: incrementBands(60), itemName: 'Javelin' }), javelin), false);
  assert.equal(sameSpec({ ...javelin, measure: () => 1 }, { ...javelin, measure: () => 1 }), false, 'closures always count as changed');
});

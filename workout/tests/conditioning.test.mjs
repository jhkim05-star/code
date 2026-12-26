import test from 'node:test';
import assert from 'node:assert/strict';
import { COND_PRESETS, CondRunner, buildCues, buildTimeline, completeManual, conditioningBests, manualRecord, paceOf, resultSummary, setLabel, validateConditioning, validateWorkout } from '../js/conditioning.js';
import { validateData } from '../js/validation.js';
import { emptyData } from '../js/config.js';
const preset = id => structuredClone(COND_PRESETS.find(p => p.id === id));
function fixture(plan) {
    let now = 1_000_000;
    const heard = [];
    const r = new CondRunner(plan, { now: () => now, audio: { cue: c => heard.push(c), done: () => heard.push({ text: 'done' }), stop() { } } });
    r.resume();
    return { r, heard, advance(ms, step = 100) { for (let t = 0; t < ms; t += step) { now += step; r.tick(); } }, jump(ms) { now += ms; r.tick(); } };
}
test('every preset passes validation and has a unique id', () => {
    COND_PRESETS.forEach(p => validateWorkout(p));
    assert.equal(new Set(COND_PRESETS.map(p => p.id)).size, COND_PRESETS.length);
});
test('single-arm swing is 20 alternating 30/30 sets with no trailing rest', () => {
    const w = validateWorkout(preset('preset_sa_swing')), { segments, total } = buildTimeline(w), work = segments.filter(s => s.kind === 'work');
    assert.equal(work.length, 20);
    assert.equal(segments.filter(s => s.kind === 'rest').length, 19);
    assert.equal(total, (10 + 20 * 30 + 19 * 30) * 1000);
    assert.equal(work.filter(s => setLabel(w, s.index).side === '왼팔').length, 10);
});
test('Cindy warns five seconds before every round of the chosen target', () => {
    const w = validateWorkout({ ...preset('preset_cindy'), rounds: 20 }), leads = buildCues(w).filter(c => c.lead);
    assert.deepEqual(leads.map(c => c.at), Array.from({ length: 20 }, (_, i) => 10000 + i * 60000 - 5000));
    const uneven = buildTimeline(validateWorkout({ ...preset('preset_cindy'), rounds: 7 }));
    assert.equal(uneven.segments.at(-1).end, uneven.total);
});
test('interval runs to completion, announces each set once and records it', () => {
    const { r, heard, advance } = fixture({ ...preset('preset_sa_swing'), rounds: 4 });
    advance(230_000);
    assert.equal(r.finished, true);
    assert.equal(heard.filter(c => c.beep === 'go').length, 4);
    assert.equal(heard.filter(c => c.lead).length, 4);
    assert.equal(heard.at(-1).text, 'done');
    assert.deepEqual([r.draftRecord().result.rounds, r.draftRecord().result.status, r.draftRecord().result.seconds], [4, 'completed', 210]);
});
test('pausing stops the clock and missed cues are not replayed after a lock', () => {
    const { r, heard, advance, jump } = fixture(preset('preset_sa_swing'));
    advance(12_000);
    r.pause();
    jump(60_000);
    assert.equal(r.elapsedMs, 12_000);
    r.resume();
    const before = heard.length;
    jump(100_000);
    assert.equal(r.elapsedMs, 112_000);
    assert.ok(heard.length - before <= 1);
});
test('for time ends on the last tapped round; taps before the start are ignored', () => {
    const { r, advance } = fixture({ name: 'x', type: 'fortime', rounds: 2, minutes: 0, movements: [{ name: '버피', amount: 10 }] });
    r.tapRound();
    assert.equal(r.taps.length, 0);
    advance(20_000);
    r.tapRound();
    advance(10_000);
    r.tapRound();
    assert.equal(r.finished, true);
    assert.deepEqual(r.draftRecord().result.splits, [10_000, 20_000]);
});
test('a snapshot restores paused at the last saved point', () => {
    const { r, advance, jump } = fixture(preset('preset_cindy'));
    advance(75_000);
    r.tapRound();
    const saved = validateConditioning({ active: r.snapshot() }).active;
    jump(500_000);
    const back = new CondRunner(null, { restore: saved });
    assert.deepEqual([back.running, back.elapsedMs, back.taps.length, back.id], [false, 75_000, 1, r.id]);
});
test('old data gains an empty section; invalid workouts are rejected', () => {
    const old = emptyData();
    delete old.conditioning;
    assert.deepEqual(validateData(old).conditioning, { workouts: [], records: [], active: null });
    assert.throws(() => validateWorkout({ name: 'a', type: 'interval', workSec: 30, restSec: 30, rounds: 5, movements: [] }), /동작/);
    assert.throws(() => validateWorkout({ ...preset('preset_cindy'), minutes: 1, rounds: 50 }), /10초/);
    assert.throws(() => validateWorkout({ ...preset('preset_cindy'), type: 'constructor' }), /방식/);
});
test('bests compare only the same workout and length', () => {
    const rec = (id, minutes, rounds) => ({ id, date: '2026-12-01', startedAt: 1, endedAt: 2, plan: validateWorkout({ ...preset('preset_cindy'), minutes }), result: { status: 'completed', seconds: 60, rounds, extraReps: null } });
    assert.deepEqual(conditioningBests([rec('a', 20, 12), rec('b', 20, 14), rec('c', 10, 8)]).map(r => r.id).sort(), ['b', 'c']);
});
test('running pace comes from time and distance; other machines keep their own unit', () => {
    const run = preset('preset_run');
    assert.deepEqual(paceOf(run, 1650, 5000), { value: '5:30', unit: '/km' });
    assert.deepEqual(paceOf(run, 1799.9, 5000), { value: '6:00', unit: '/km' });
    assert.equal(paceOf(run, 1650, null), null);
    assert.equal(paceOf(run, 0, 5000), null);
    assert.deepEqual(paceOf(preset('preset_row'), 480, 2000), { value: '2:00', unit: '/500m' });
    assert.deepEqual(paceOf(preset('preset_bike'), 3600, 25000), { value: '25.0', unit: 'km/h' });
});
test('manual records keep the chosen date, survive validation and flag short workouts', () => {
    const run = manualRecord(preset('preset_run'));
    assert.equal(run.result.seconds, null);
    Object.assign(run.result, { seconds: 1650, distanceM: 5000 });
    const saved = validateConditioning({ records: [completeManual(run, '2026-12-20')] }).records[0];
    assert.deepEqual([saved.date, saved.manual, saved.endedAt - saved.startedAt, resultSummary(saved)], ['2026-12-20', true, 1650000, '27:30 · 5.00km · 5:30/km']);
    const swing = manualRecord(preset('preset_sa_swing'));
    swing.result.rounds = 12;
    assert.equal(completeManual(swing, '2026-12-20').result.status, 'partial');
});
test('a superset counts one set only after every movement and rests between all of them', () => {
    const w = validateWorkout({ ...preset('preset_pp_thruster'), rounds: 2 }), work = buildTimeline(w).segments.filter(s => s.kind === 'work');
    assert.deepEqual(work.map(s => setLabel(w, s.index).movement.name), ['1풀업 1푸시업', '쓰러스터', '1풀업 1푸시업', '쓰러스터']);
    assert.deepEqual(buildCues(w).filter(c => c.lead).map(c => c.text), ['5초 전, 1풀업 1푸시업', '5초 전, 쓰러스터', '5초 전, 1풀업 1푸시업', '5초 전, 쓰러스터']);
    const { r, advance } = fixture(w);
    advance(45_000);
    assert.equal(r.completedSets, 0);
    advance(60_000);
    assert.equal(r.completedSets, 1);
    advance(120_000);
    assert.deepEqual([r.draftRecord().result.rounds, r.draftRecord().result.status, r.draftRecord().result.seconds], [2, 'completed', 210]);
});

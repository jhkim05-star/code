/** Conditioning screens: list, start options, builder, timer, result and record detail. */
import { h, mount, pageHead, field, stepper, switchRow, weightInput, numberInput, confirmSheet, toast, empty } from '../ui.js';
import { conditioning, saveCondWorkout, deleteCondWorkout, saveCondActive, finishConditioning, saveCondRecord, deleteCondRecord, settings, storageStatus, flush } from '../store.js';
import { COND_PRESETS, COND_TYPES, MOVE_UNITS, MOVE_SUGGESTIONS, MACHINES, CondRunner, validateWorkout, planSummary, resultSummary, setLabel, worksPerSet, repsPerRound, plannedSeconds, isPreset, clock, paceOf, manualRecord, completeManual } from '../conditioning.js';
import { speak, beep, stopSpeaking, unlockAudio } from '../voice.js';
import { fmtDate, todayYmd, parseYmd, fmtWeight, finite, readWeightInput } from '../util.js';
import { go } from '../app.js';
const findWorkout = id => conditioning().workouts.find(w => w.id === id) || COND_PRESETS.find(w => w.id === id) || null;
const audio = {
    cue(c) {
        if (c.beep === 'tick')
            beep(660, 110, .16);
        else if (c.beep === 'go')
            beep(1046, 420, .22);
        else if (c.beep === 'stop')
            beep(440, 420, .22);
        if (c.text)
            speak(c.text, { interrupt: true });
    },
    done() { beep(1046, 700, .22); speak('운동 완료. 수고하셨습니다', { key: 'cue.workout_done', interrupt: true }); },
    stop: stopSpeaking,
};
const moveText = m => `${m.name}${m.amount ? ` ${m.amount}${m.unit}` : ''}${m.weight != null ? ` · ${fmtWeight(m.weight, settings().unit)}` : ''}`;
const backButton = path => h('button.btn-sm', { onclick: () => go(path) }, '돌아가기');
const missing = root => mount(root, pageHead('컨디셔닝', '', backButton('/cond')), empty('그 항목을 찾을 수 없어요.'));

export function conditioningCard() {
    const active = conditioning().active;
    return h('.card.cond-entry', null, h('h3', null, '컨디셔닝'), h('p.hint', null, active ? `진행 중 · ${active.plan.name}` : '인터벌, Cindy, 러닝·자전거·로잉, 나만의 와드'), h('button.btn-block', { class: active ? 'btn-primary' : '', onclick: () => go(active ? '/cond/run' : '/cond') }, active ? '이어하기·기록 복구' : '컨디셔닝 시작'));
}
export function conditioningRow(r) {
    return h('button.hrow', { onclick: () => go('/cond/record/' + r.id) }, h('.hd', null, r.date.slice(5).replace('-', '/')), h('.hb', null, h('.ht', null, r.plan.name), h('.hm', null, `컨디셔닝 · ${resultSummary(r)}`)));
}
export function conditioningOn(date) { return conditioning().records.filter(r => r.date === date); }

export const renderCondLogList = root => renderCondList(root, [], { log: true });
export function renderCondList(root, params, { log = false } = {}) {
    const mine = conditioning().workouts, active = conditioning().active;
    const row = w => h('li', null, h('button', { onclick: () => go((log ? '/cond/log/' : '/cond/start/') + w.id) }, h('span', null, w.name, h('small.cond-sub', null, planSummary(w))), h('small.cond-type', null, COND_TYPES[w.type].label)));
    const group = (title, items) => h('.card', null, h('h3', null, title), h('ul.picker', null, ...items.map(row)));
    mount(root, pageHead(log ? '컨디셔닝 직접 기록' : '컨디셔닝', log ? '이미 한 운동을 골라 결과를 입력해요' : '타이머가 시작과 휴식을 소리로 알려줘요', backButton(log ? '/history' : '/exec')),
        log ? group('러닝·유산소', COND_PRESETS.filter(w => w.type === 'cardio')) : null,
        active && !log ? conditioningCard() : null,
        h('.card', null, h('.card-head', null, h('h3', null, '나만의 와드'), h('button.btn-sm.btn-primary', { onclick: () => go('/cond/new') }, '＋ 만들기')), mine.length ? h('ul.picker', null, ...mine.map(row)) : h('p.hint', null, '동작·시간·라운드를 정해 직접 만들 수 있어요.')),
        group('인터벌', COND_PRESETS.filter(w => w.type === 'interval' && !w.machine)),
        group('와드', COND_PRESETS.filter(w => ['pace', 'amrap', 'fortime'].includes(w.type))),
        group(log ? '유산소 인터벌' : '러닝·유산소', COND_PRESETS.filter(w => w.machine && (!log || w.type !== 'cardio'))),
        log ? null : h('button.btn-block', { onclick: () => go('/cond/log') }, '타이머 없이 직접 기록'));
}

/** Timing controls shared by the start screen and the builder. They edit w in place. */
function timingFields(w, repaint, { cues = true } = {}) {
    const sec = v => clock(v), rows = [];
    const step = (key, label, min, max, inc, format, hint) => rows.push(field(label, stepper({ value: w[key], min, max, step: inc, format, label, onchange: v => { w[key] = v; repaint(); } }), hint));
    if (w.type === 'interval') {
        step('workSec', '운동 시간', 5, 3600, 5, sec);
        step('restSec', '휴식 시간', 0, 3600, 5, sec);
        step('rounds', w.sides ? '전체 세트 (양팔 합계)' : '세트 수', w.sides ? 2 : 1, 200, w.sides ? 2 : 1, v => w.sides ? `${v}세트 · 한 팔 ${v / 2}` : `${v}세트`);
    }
    if (w.type === 'pace') {
        step('minutes', '제한시간', 1, 180, 1, v => `${v}분`);
        step('rounds', '목표 라운드', 1, 200, 1, v => `${v}라운드`);
    }
    if (w.type === 'amrap')
        step('minutes', '제한시간', 1, 180, 1, v => `${v}분`);
    if (w.type === 'fortime') {
        step('rounds', '라운드 수', 1, 200, 1, v => `${v}라운드`);
        step('minutes', '제한시간', 0, 180, 1, v => v ? `${v}분` : '없음');
    }
    if (w.type === 'cardio') {
        step('minutes', '목표 시간', 0, 180, 5, v => v ? `${v}분` : '없음', '목표 시간이 되면 자동으로 끝나요. 없음이면 직접 끝낼 때까지 재요.');
        step('distanceM', '목표 거리', 0, 500000, 500, v => v ? `${v.toLocaleString('ko-KR')}m` : '없음', '거리는 자동으로 재지 못해요. 끝난 뒤 직접 입력해 주세요.');
    }
    if (!cues)
        return rows;
    if (['interval', 'pace'].includes(w.type))
        step('leadSec', w.type === 'pace' ? '라운드 시작 전 알림' : '세트 시작 전 알림', 0, 30, 1, v => v ? `${v}초 전` : '끔');
    step('prepSec', '첫 시작 준비', 0, 60, 5, v => v ? `${v}초` : '없음');
    return rows;
}
function moveFields(w) {
    return w.movements.map(m => {
        if (w.machine)
            return h('p', null, moveText(m));
        const input = weightInput(m.weight, settings().unit);
        input.placeholder = '맨몸은 비워두기';
        input.addEventListener('change', () => { try { readWeight(input, m); } catch (e) { toast(e.message); } });
        return field(`${m.name}${m.amount ? ` ${m.amount}${m.unit}` : ''} · 무게 (${settings().unit})`, input);
    });
}
function readWeight(input, m) { m.weight = readWeightInput(input, m.weight, settings().unit); }

export function renderCondStart(root, [id]) {
    const source = findWorkout(id);
    if (!source)
        return missing(root);
    // A preset opens with the values used last time; a custom WOD always opens as it was saved.
    const last = isPreset(id) ? conditioning().records.findLast(r => !r.manual && r.plan.id === id && r.plan.type === source.type) : null;
    const w = structuredClone(last ? { ...source, ...last.plan, name: source.name } : source), summary = h('p.cond-summary', { 'aria-live': 'polite' });
    const paint = () => {
        const total = plannedSeconds(w);
        summary.textContent = planSummary(w) + (w.type === 'interval' && total ? ` · 총 ${clock(total)}` : '');
    };
    paint();
    const history = conditioning().records.filter(r => r.plan.id === id).slice(-3).reverse();
    mount(root, pageHead(w.name, COND_TYPES[w.type].label, backButton('/cond')),
        h('.card', null, summary, ...moveFields(w), w.note ? h('p.hint', null, w.note) : null),
        h('button.btn-block.btn-primary.btn-lg', { onclick: () => begin(w) }, '시작'),
        h('button.btn-block', { style: { marginTop: '10px' }, onclick: () => go('/cond/log/' + id) }, '타이머 없이 기록만 하기'),
        h('details.cond-options', { open: true }, h('summary', null, '시간·세트 바꾸기'), h('.card', null, ...timingFields(w, paint))),
        history.length ? h('.card', null, h('h3', null, '최근 기록'), ...history.map(conditioningRow)) : null,
        h('.btn-row', null, isPreset(id)
            ? h('button', { onclick: () => go('/cond/new/' + id) }, '복사해서 내 와드 만들기')
            : h('button', { onclick: () => go('/cond/edit/' + id) }, '와드 수정'),
            isPreset(id) ? null : h('button.btn-danger', { onclick: async () => {
                if (!await confirmSheet({ title: '이 와드를 삭제할까요?', body: '이미 저장한 운동 기록은 유지됩니다.', confirmText: '삭제', danger: true }))
                    return;
                deleteCondWorkout(id);
                await flush();
                go('/cond');
            } }, '와드 삭제')));
}
/** Type in a workout that is already done, without running the timer. */
export function renderCondLog(root, [id]) {
    const source = findWorkout(id);
    if (!source)
        return missing(root);
    const w = structuredClone(source), cardio = w.type === 'cardio';
    if (cardio)
        w.minutes = w.distanceM = 0;
    const record = manualRecord(w), form = resultForm(record);
    const dateInput = h('input', { type: 'date', value: todayYmd(), max: todayYmd() });
    mount(root, pageHead(w.name, '타이머 없이 직접 기록', backButton('/cond/log')),
        h('.card', null, field('운동 날짜', dateInput), ...(cardio ? [] : [...timingFields(w, () => form.suggestSeconds(plannedSeconds(w)), { cues: false }), ...moveFields(w)])),
        h('.card', null, h('h3', null, '실제로 한 결과'), ...form.fields),
        h('button.btn-block.btn-primary.btn-lg', { onclick: async () => {
            parseYmd(dateInput.value);
            if (dateInput.value > todayYmd())
                throw new Error('실제 기록에는 미래 날짜를 넣을 수 없어요.');
            record.plan = validateWorkout(w);
            form.read();
            if (w.type !== 'cardio' && record.result.rounds == null)
                throw new Error('실제로 한 세트나 라운드를 입력해 주세요.');
            const done = completeManual(record, dateInput.value);
            saveCondRecord(done);
            await flush();
            go('/cond/record/' + done.id, { replace: true });
        } }, '기록 저장'));
}
async function begin(w) {
    if (storageStatus().readOnly)
        throw new Error(storageStatus().message);
    const plan = validateWorkout(w);
    unlockAudio();
    if (conditioning().active && !await confirmSheet({ title: '진행 중인 컨디셔닝이 있어요', body: `${conditioning().active.plan.name} 진행 기록을 버리고 새로 시작할까요?`, confirmText: '버리고 새로 시작', danger: true }))
        return;
    autoStart = new CondRunner(plan).snapshot();
    saveCondActive(autoStart);
    go('/cond/run');
}
let autoStart = null;

export function renderCondBuilder(root, [mode, id]) {
    const source = id ? findWorkout(id) : null;
    if (id && !source)
        return missing(root);
    const w = { prepSec: 10, leadSec: 5, note: '', machine: '', sides: false, superset: false, movements: [], workSec: 30, restSec: 30, rounds: 10, minutes: 20, distanceM: 0, name: '', type: 'interval', ...structuredClone(source || {}) };
    if (mode === 'new') {
        delete w.id;
        if (source)
            w.name = `${source.name} (내 버전)`;
    }
    const body = h('div'), summary = h('p.cond-summary', { 'aria-live': 'polite' });
    const nameInput = h('input', { type: 'text', maxLength: 100, value: w.name, placeholder: '예: 토요일 와드', oninput: e => { w.name = e.target.value; } });
    const paintSummary = () => { summary.textContent = planSummary(w); };
    const suggestions = h('datalist#cond-moves', null, ...MOVE_SUGGESTIONS.map(value => h('option', { value })));
    function moveRow(m, i) {
        const name = h('input', { type: 'text', maxLength: 100, value: m.name, placeholder: '동작 이름', list: 'cond-moves', autocomplete: 'off', 'aria-label': `${i + 1}번 동작 이름`, oninput: e => { m.name = e.target.value; } });
        const amount = numberInput(m.amount, { min: 1, max: 100000, label: `${i + 1}번 동작 수량` });
        amount.placeholder = '수량';
        amount.addEventListener('input', () => { m.amount = amount.value === '' ? null : Number(amount.value); });
        const weight = weightInput(m.weight, settings().unit);
        weight.placeholder = `무게 ${settings().unit}`;
        weight.setAttribute('aria-label', `${i + 1}번 동작 무게 (${settings().unit})`);
        weight.addEventListener('change', () => { try { readWeight(weight, m); } catch (e) { toast(e.message); } });
        const unit = h('select', { 'aria-label': `${i + 1}번 동작 단위`, onchange: e => { m.unit = e.target.value; } }, ...MOVE_UNITS.map(u => h('option', { value: u, selected: u === m.unit }, u)));
        return h('.cond-move', null, h('.row', null, h('.grow', null, name),
            h('button.btn-sm', { 'aria-label': `${i + 1}번 동작 위로`, disabled: i === 0, onclick: () => { w.movements.splice(i - 1, 0, w.movements.splice(i, 1)[0]); paint(); } }, '↑'),
            h('button.btn-sm.btn-danger', { 'aria-label': `${i + 1}번 동작 삭제`, onclick: () => { w.movements.splice(i, 1); paint(); } }, '✕')),
            h('.cond-move-values', null, w.type === 'interval' ? null : amount, w.type === 'interval' ? null : unit, weight));
    }
    function paint() {
        paintSummary();
        mount(body,
            h('.card', null, h('h3', null, '방식'), h('.chips', null, ...Object.entries(COND_TYPES).map(([type, t]) => h('button.chip', { 'aria-pressed': w.type === type, onclick: () => {
                w.type = type;
                if (['pace', 'amrap'].includes(type) && !w.minutes)
                    w.minutes = 20;
                paint();
            } }, t.label))), h('p.hint', null, COND_TYPES[w.type].hint),
                w.type === 'interval' ? switchRow('슈퍼세트', '아래 동작을 모두 한 번씩 해야 한 세트로 세요. 동작 사이에도 쉬어요.', w.superset, v => { w.superset = v; if (v) w.sides = false; paint(); }) : null,
                w.type === 'interval' && !w.superset ? switchRow('오른팔·왼팔 번갈아', '세트마다 팔을 바꾸고 어느 팔인지 알려줘요.', w.sides, v => { w.sides = v; if (v && w.rounds % 2) w.rounds++; paint(); }) : null),
            w.type === 'cardio' ? h('.card', null, field('종류', h('select', { onchange: e => { w.machine = e.target.value; } }, ...[...new Set(['', ...MACHINES, w.machine])].map(m => h('option', { value: m, selected: m === w.machine }, m || '종류 선택')))))
                : h('.card', null, h('h3', null, w.type === 'interval' ? w.superset ? '한 세트 동작 (차례로)' : '동작 (여러 개면 세트마다 차례로)' : '한 라운드 동작'), ...w.movements.map(moveRow), h('button.btn-block', { onclick: () => { w.movements.push({ name: '', amount: null, unit: '회', weight: null }); paint(); body.querySelector('.cond-move:last-of-type input')?.focus(); } }, '＋ 동작 추가')),
            h('.card', null, h('h3', null, '시간'), summary, ...timingFields(w, paintSummary)));
    }
    paint();
    mount(root, pageHead(mode === 'edit' ? '와드 수정' : '나만의 와드 만들기', '', backButton(id ? '/cond/start/' + id : '/cond')), suggestions,
        h('.card', null, field('와드 이름', nameInput)), body,
        h('.card', null, field('메모', h('textarea', { maxLength: 2000, value: w.note, oninput: e => { w.note = e.target.value; } }))),
        h('button.btn-block.btn-primary.btn-lg', { onclick: async () => {
            if (w.type === 'cardio') {
                w.movements = [];
                if (!w.machine)
                    throw new Error('유산소 종류를 선택해 주세요.');
            }
            else if (!isPreset(id))
                w.machine = '';
            const saved = saveCondWorkout(w);
            await flush();
            toast('와드를 저장했어요.');
            go('/cond/start/' + saved.id);
        } }, '와드 저장'));
}

export function renderCondRun(root) {
    if (storageStatus().readOnly)
        throw new Error(storageStatus().message);
    const active = conditioning().active;
    if (!active) {
        go('/cond', { replace: true });
        return;
    }
    let alive = true, saved = false, lock = null, wasFinished = active.finished;
    const fresh = autoStart?.id === active.id;
    autoStart = null;
    const persist = () => {
        if (saved)
            return;
        try {
            saveCondActive(r.snapshot()).catch(() => { });
        }
        catch (e) {
            toast(e.message, 6000);
        }
    };
    const r = new CondRunner(null, { restore: active, audio, ontick: () => sync(), onchange: () => { persist(); r.finished ? showResult() : rebuild(); } });
    if (fresh)
        r.cueIndex = 0;
    const w = r.plan, tapped = ['pace', 'amrap', 'fortime'].includes(w.type);
    const bar = h('i'), big = h('span.big'), label = h('.cond-now', { 'aria-live': 'polite' }), phase = h('.phase'), total = h('.run-elapsed'), next = h('.run-next'), rounds = h('.cond-rounds'), actions = h('.run-actions');
    const counter = h('.counter', null, phase, big, label);
    const view = h('.run.cond-run', { onpointerdown: () => unlockAudio() }, h('.run-top', null, h('span.eyebrow', null, w.name), h('span.pill', null, COND_TYPES[w.type].label)), h('.run-progress', { 'aria-hidden': 'true' }, bar), counter, next,
        w.movements.length && w.type !== 'interval' ? h('ul.cond-moves', null, ...w.movements.map(m => h('li', null, moveText(m)))) : null, rounds, total, actions);
    async function wake() {
        if (!settings().keepAwake || lock || !navigator.wakeLock || document.visibilityState !== 'visible')
            return;
        try {
            const got = await navigator.wakeLock.request('screen');
            if (!alive)
                return void got.release();
            lock = got;
            got.addEventListener('release', () => { lock = null; });
        }
        catch { /* The timer still works; the screen may dim. */ }
    }
    const setText = (seg, i = seg.index) => {
        const { movement, side } = setLabel(w, i);
        return [side, movement.name, movement.weight != null ? fmtWeight(movement.weight, settings().unit) : ''].filter(Boolean).join(' · ');
    };
    const setNumber = seg => Math.floor(seg.index / worksPerSet(w)) + 1;
    function sync() {
        if (!alive || r.finished)
            return;
        const seg = r.segment, upcoming = r.next, left = Math.ceil(r.segmentLeftMs / 1000);
        view.dataset.kind = r.running ? seg.kind : 'paused';
        bar.style.width = `${r.openEnded ? 0 : r.elapsedMs / r.total * 100}%`;
        big.textContent = clock(seg.kind === 'open' && (r.openEnded || w.type === 'fortime') ? Math.floor(r.activeMs / 1000) : left);
        const state = seg.kind === 'prep' ? '준비' : seg.kind === 'work' ? `${setNumber(seg)} / ${w.rounds}세트` : seg.kind === 'rest' ? '휴식' : seg.kind === 'round' ? `${seg.index + 1} / ${w.rounds}라운드` : r.openEnded || w.type === 'fortime' ? '경과 시간' : '남은 시간';
        phase.textContent = r.running ? state : `일시정지 · ${state}`;
        const text = seg.kind === 'work' ? setText(seg) : seg.kind === 'round' ? '다음 라운드 시작까지' : seg.kind === 'open' && w.machine ? w.machine : '';
        if (label.textContent !== text)
            label.textContent = text;
        next.textContent = upcoming?.kind === 'work' ? `다음 · ${setNumber(upcoming)}세트 ${setText(upcoming)}` : upcoming?.kind === 'rest' ? `다음 · 휴식 ${w.restSec}초` : '';
        next.hidden = !next.textContent;
        total.textContent = r.openEnded ? '' : w.type === 'fortime' ? `제한시간 ${w.minutes}분` : `전체 남은 시간 ${clock(Math.ceil((r.total - Math.max(r.elapsedMs, r.prep)) / 1000))}`;
        if (tapped) {
            const due = seg.kind === 'round' ? seg.index : 0, diff = r.taps.length - due;
            rounds.textContent = `완료 ${r.taps.length}${w.type === 'amrap' ? '' : ` / ${w.rounds}`}라운드${w.type === 'pace' && seg.kind === 'round' && diff < 0 ? ` · 목표보다 ${-diff}라운드 늦음` : ''}`;
        }
    }
    function rebuild() {
        if (!alive || r.finished)
            return;
        const started = r.elapsedMs >= r.prep;
        mount(actions,
            tapped && r.running ? h('button.btn-block.btn-primary.cond-tap', { disabled: !started, onclick: () => r.tapRound() }, '라운드 완료') : null,
            h('.btn-row', null, r.running ? h('button.btn-lg', { onclick: () => r.pause() }, '일시정지') : h('button.btn-lg.btn-primary', { onclick: () => { unlockAudio(); r.resume(); wake(); } }, '이어하기'),
                tapped && r.taps.length ? h('button.btn-lg', { onclick: () => r.undoRound() }, '라운드 −1') : null),
            h('button.btn-block.btn-danger', { onclick: stop }, '끝내기'));
        sync();
    }
    async function stop() {
        r.pause();
        if (await confirmSheet({ title: '여기서 끝낼까요?', body: '지금까지 한 내용을 확인하고 저장할 수 있어요. 취소하면 일시정지 상태로 돌아갑니다.', confirmText: '끝내기' }) && alive)
            r.finish();
    }
    function showResult() {
        if (!alive)
            return;
        lock?.release?.();
        const record = r.draftRecord(), form = resultForm(record);
        if (w.type === 'pace' && !r.taps.length)
            form.note = `라운드 완료를 누르지 않아 비워 뒀어요. 지나간 목표는 ${r.scheduledRounds}라운드입니다.`;
        mount(root, h('div', null, h('h1', null, record.result.status === 'completed' ? '수고하셨어요' : '여기까지 기록'), h('p.hint', null, `${w.name} · ${planSummary(w)}`), form.note ? h('p.hint.warning', null, form.note) : null, h('.card', null, ...form.fields),
            h('.stack', null, h('button.btn-primary.btn-lg', { onclick: async () => {
                form.read();
                saved = true;
                try {
                    await finishConditioning(record);
                }
                catch (e) {
                    saved = false;
                    throw e;
                }
                if (alive)
                    go('/cond/record/' + record.id, { replace: true });
            } }, '기록 저장'), h('button.btn-danger', { onclick: async () => {
                if (!await confirmSheet({ title: '이 기록을 버릴까요?', confirmText: '버리기', danger: true }))
                    return;
                saved = true;
                await saveCondActive(null);
                if (alive)
                    go('/cond', { replace: true });
            } }, '저장하지 않기'))));
    }
    const onVisible = () => {
        if (document.visibilityState === 'hidden')
            persist();
        else if (!r.finished) {
            unlockAudio();
            r.tick();
            wake();
        }
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => r.tick(), 100);
    if (wasFinished)
        showResult();
    else {
        mount(root, view);
        if (fresh)
            r.resume();
        rebuild();
        wake();
    }
    return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisible);
        if (!saved && !r.finished) {
            r.pause();
            persist();
        }
        alive = false;
        lock?.release?.();
    };
}

/** Values the timer cannot measure stay empty until the person types them. */
function resultForm(record, { saved = false } = {}) {
    const { plan: w, result: x } = record, fields = [], readers = [];
    const num = (label, value, max, apply, { step = 1, hint } = {}) => {
        const input = numberInput(value, { min: 0, max, step, label });
        fields.push(field(label, input, hint));
        readers.push(() => apply(finite(input.value, 0, max, label, { nullable: true, integer: step === 1 })));
        return input;
    };
    if (w.type === 'interval')
        num(`실제로 한 세트 (목표 ${w.rounds})`, x.rounds, 1000, v => { x.rounds = v; });
    else if (w.type !== 'cardio') {
        num(`완료한 라운드${w.type === 'amrap' ? '' : ` (목표 ${w.rounds})`}`, w.type === 'pace' && !x.rounds && !saved ? null : x.rounds, 1000, v => {
            if (v == null)
                throw new Error('완료한 라운드를 입력해 주세요.');
            x.rounds = v;
        });
        if (w.type !== 'fortime' && repsPerRound(w))
            num('마지막 라운드 추가 횟수', x.extraReps, 100000, v => { x.extraReps = v; }, { hint: '끝까지 못 한 라운드에서 한 횟수예요. 없으면 비워두세요.' });
    }
    const min = numberInput(x.seconds == null ? null : Math.floor(x.seconds / 60), { min: 0, max: 1440, label: '분' }), sec = numberInput(x.seconds == null ? null : x.seconds % 60, { min: 0, max: 59, label: '초' });
    fields.push(field('운동 시간 (분 : 초)', h('.row', null, min, h('span', null, ':'), sec)));
    const seconds = () => finite(min.value || 0, 0, 1439, '분', { integer: true }) * 60 + finite(sec.value || 0, 0, 59, '초', { integer: true });
    readers.push(() => {
        if (!seconds())
            throw new Error('운동 시간을 입력해 주세요.');
        x.seconds = seconds();
    });
    let timeTouched = false;
    for (const input of [min, sec])
        input.addEventListener('input', () => { timeTouched = true; });
    const suggestSeconds = value => {
        if (timeTouched)
            return;
        min.value = value == null ? '' : Math.floor(value / 60);
        sec.value = value == null ? '' : value % 60;
    };
    if (w.type === 'cardio' || w.machine) {
        const distance = num('거리 (km)', x.distanceM == null ? null : x.distanceM / 1000, 1000, v => { x.distanceM = v == null ? null : Math.round(v * 1000); }, { step: 0.001 });
        if (w.type === 'cardio') {
            const pace = h('output.cond-pace', { 'aria-live': 'polite' });
            const paint = () => {
                let found = null;
                try {
                    found = paceOf(w, seconds(), Number(distance.value) * 1000);
                }
                catch { /* Invalid input is reported when saving. */ }
                pace.textContent = found ? `${found.unit === 'km/h' ? '평균 속도' : '평균 페이스'} ${found.value} ${found.unit}` : '시간과 거리를 넣으면 자동으로 계산해요.';
            };
            for (const input of [min, sec, distance])
                input.addEventListener('input', paint);
            paint();
            fields.push(pace);
        }
        num('칼로리 (kcal)', x.calories, 20000, v => { x.calories = v; });
        num('평균 파워 (W)', x.watts, 3000, v => { x.watts = v; });
    }
    const comment = h('textarea', { maxLength: 20000, value: record.comment });
    fields.push(field('메모', comment));
    readers.push(() => { record.comment = comment.value; });
    return { fields, read: () => readers.forEach(f => f()), suggestSeconds, note: '' };
}
export function renderCondRecord(root, [id]) {
    const stored = conditioning().records.find(r => r.id === id);
    if (!stored)
        return missing(root);
    const record = structuredClone(stored), { plan: w, result: x } = record, form = resultForm(record, { saved: true }), reps = repsPerRound(w), kpis = [];
    const kpi = (v, k) => kpis.push(h('.kpi', null, h('.v', null, v), h('.k', null, k)));
    if (x.rounds != null)
        kpi(String(x.rounds), w.type === 'interval' ? '세트' : '라운드');
    kpi(clock(x.seconds), '시간');
    if (reps && x.rounds != null)
        kpi((reps * x.rounds + (x.extraReps || 0)).toLocaleString('ko-KR'), '총 횟수');
    if (x.distanceM && x.seconds) {
        kpi(`${(x.distanceM / 1000).toFixed(2)}`, 'km');
        const pace = paceOf(w, x.seconds, x.distanceM);
        if (pace)
            kpi(pace.value, pace.unit);
    }
    const splits = x.splits.map((t, i) => (t - (x.splits[i - 1] || 0)) / 1000);
    mount(root, pageHead(w.name, `${fmtDate(record.date)} · ${x.status === 'completed' ? '완료' : '일부 진행'}${record.manual ? ' · 직접 기록' : ''}`, h('button.btn-sm', { onclick: () => go('/history') }, '목록')), h('.kpis', null, ...kpis),
        w.type === 'cardio' && !w.minutes && !w.distanceM ? null : h('.card', null, h('h3', null, '한 내용'), h('p.hint', null, planSummary(w)), ...w.movements.map(m => h('p', null, moveText(m)))),
        splits.length ? h('.card', null, h('h3', null, '라운드별 시간'), h('.chips', null, ...splits.map((s, i) => h('span.pill', null, `${i + 1} · ${clock(s)}`)))) : null,
        h('.card', null, h('h3', null, '기록 수정'), ...form.fields, h('button.btn-block.btn-primary', { onclick: async () => {
            form.read();
            saveCondRecord(record);
            await flush();
            toast('기록을 저장했어요.');
            renderCondRecord(root, [id]);
        } }, '수정 저장')),
        h('.stack', null, h('button', { onclick: () => go('/cond') }, '컨디셔닝 목록'), h('button.btn-danger', { onclick: async () => {
            if (!await confirmSheet({ title: '이 컨디셔닝 기록을 삭제할까요?', confirmText: '기록 삭제', danger: true }))
                return;
            deleteCondRecord(id);
            await flush();
            go('/history');
        } }, '기록 삭제')));
}

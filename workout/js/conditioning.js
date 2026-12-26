/** Conditioning workouts: presets, validation, cue timeline and a wall-clock runner. No DOM here. */
import { uid, finite, parseYmd, ymd, clone } from './util.js';
export const COND_TYPES = {
    interval: { label: '인터벌', hint: '정한 시간 운동하고 정한 시간 쉬기를 반복해요.' },
    pace: { label: '목표 라운드', hint: '제한시간을 목표 라운드로 나눠, 매 라운드 시작을 알려줘요.' },
    amrap: { label: 'AMRAP', hint: '제한시간 동안 가능한 많은 라운드를 해요.' },
    fortime: { label: '포 타임', hint: '정한 라운드를 끝내는 데 걸린 시간을 재요.' },
    cardio: { label: '유산소', hint: '러닝·자전거·로잉 등 시간이나 거리로 하는 운동이에요.' },
};
export const MOVE_UNITS = ['회', 'm', 'kcal', '초'];
export const MOVE_SUGGESTIONS = ['싱글암 케틀벨 스윙', '케틀벨 스윙', '케틀벨 스내치', '케틀벨 클린 앤 저크', '고블릿 스쿼트', '풀업', '푸시업', '1풀업 1푸시업', '에어 스쿼트', '버피', '박스 점프', '월볼', '쓰러스터', '더블언더', '줄넘기', '싯업', '런지', '마운틴 클라이머', '덤벨 스내치', '달리기', '로잉머신', '실내자전거', '에어바이크'];
export const MACHINES = ['러닝', '실내자전거', '로잉머신', '트레드밀', '일립티컬', '스텝밀', '에어바이크', '스키에르그'];
const MAX_OPEN_SEC = 6 * 3600;
const move = (name, amount = null, unit = '회') => ({ name, amount, unit, weight: null });
const base = { prepSec: 10, leadSec: 5, note: '', movements: [], sides: false, superset: false, machine: '' };
export const COND_PRESETS = [
    { ...base, id: 'preset_sa_swing', name: '싱글암 케틀벨 스윙', type: 'interval', workSec: 30, restSec: 30, rounds: 20, sides: true, movements: [move('싱글암 케틀벨 스윙')] },
    { ...base, id: 'preset_sa_cj', name: '싱글암 클린 앤 저크', type: 'interval', workSec: 30, restSec: 30, rounds: 20, sides: true, movements: [move('케틀벨 클린 앤 저크')] },
    { ...base, id: 'preset_swing', name: '투핸드 케틀벨 스윙', type: 'interval', workSec: 30, restSec: 30, rounds: 10, movements: [move('케틀벨 스윙')] },
    { ...base, id: 'preset_pp_thruster', name: '1풀업 1푸시업 + 쓰러스터', type: 'interval', workSec: 30, restSec: 30, rounds: 10, superset: true, note: '풀업 1회와 푸시업 1회를 번갈아 30초, 쉬고, 쓰러스터 30초, 쉬고가 한 세트예요.', movements: [move('1풀업 1푸시업'), move('쓰러스터')] },
    { ...base, id: 'preset_thruster', name: '쓰러스터', type: 'interval', workSec: 30, restSec: 30, rounds: 10, movements: [move('쓰러스터')] },
    { ...base, id: 'preset_pull_push', name: '1풀업 1푸시업', type: 'interval', workSec: 30, restSec: 30, rounds: 10, note: '풀업 1회와 푸시업 1회를 번갈아 반복해요.', movements: [move('1풀업 1푸시업')] },
    { ...base, id: 'preset_tabata', name: '타바타 버피', type: 'interval', workSec: 20, restSec: 10, rounds: 8, movements: [move('버피')] },
    { ...base, id: 'preset_cindy', name: 'Cindy', type: 'pace', minutes: 20, rounds: 15, movements: [move('풀업', 5), move('푸시업', 10), move('에어 스쿼트', 15)] },
    { ...base, id: 'preset_cindy_amrap', name: 'Cindy (AMRAP)', type: 'amrap', minutes: 20, movements: [move('풀업', 5), move('푸시업', 10), move('에어 스쿼트', 15)] },
    { ...base, id: 'preset_run', name: '러닝', type: 'cardio', machine: '러닝', minutes: 0, distanceM: 0 },
    { ...base, id: 'preset_bike', name: '실내자전거', type: 'cardio', machine: '실내자전거', minutes: 30, distanceM: 0 },
    { ...base, id: 'preset_row', name: '로잉머신', type: 'cardio', machine: '로잉머신', minutes: 20, distanceM: 0 },
    { ...base, id: 'preset_row_2k', name: '로잉 2,000m', type: 'cardio', machine: '로잉머신', minutes: 0, distanceM: 2000 },
    { ...base, id: 'preset_row_int', name: '로잉 인터벌', type: 'interval', machine: '로잉머신', workSec: 60, restSec: 60, rounds: 8, movements: [move('로잉머신')] },
    { ...base, id: 'preset_bike_int', name: '자전거 인터벌', type: 'interval', machine: '실내자전거', workSec: 30, restSec: 60, rounds: 10, movements: [move('실내자전거')] },
    { ...base, id: 'preset_tread', name: '트레드밀', type: 'cardio', machine: '트레드밀', minutes: 30, distanceM: 0 },
    { ...base, id: 'preset_ellip', name: '일립티컬', type: 'cardio', machine: '일립티컬', minutes: 30, distanceM: 0 },
    { ...base, id: 'preset_step', name: '스텝밀', type: 'cardio', machine: '스텝밀', minutes: 20, distanceM: 0 },
];
export const isPreset = id => COND_PRESETS.some(p => p.id === id);
const int = { integer: true };
function str(v, label, max, required = false) {
    if (typeof (v ?? '') !== 'string' || (v ?? '').length > max || (required && !v?.trim()))
        throw new Error(required && !v?.trim?.() ? `${label}을 입력해 주세요.` : `${label}이 올바르지 않습니다.`);
    return (v ?? '').trim();
}
const list = (v, label, max) => {
    if (!Array.isArray(v) || v.length > max)
        throw new Error(`${label} 목록이 올바르지 않습니다.`);
    return v;
};
const plain = (v, label) => {
    if (!v || typeof v !== 'object' || Array.isArray(v))
        throw new Error(`${label} 형식이 올바르지 않습니다.`);
    return v;
};
export function validateWorkout(raw) {
    plain(raw, '와드');
    if (!Object.hasOwn(COND_TYPES, raw.type))
        throw new Error('와드 방식이 올바르지 않습니다.');
    const w = {
        id: raw.id == null ? uid('wod') : str(raw.id, '와드 ID', 160, true), name: str(raw.name, '와드 이름', 100, true), type: raw.type,
        note: str(raw.note, '메모', 2000), machine: str(raw.machine, '기구', 60), superset: raw.type === 'interval' && raw.superset === true, sides: raw.type === 'interval' && raw.sides === true && raw.superset !== true,
        prepSec: finite(raw.prepSec ?? 10, 0, 60, '시작 준비 시간', int), leadSec: finite(raw.leadSec ?? 5, 0, 30, '시작 전 알림', int),
        movements: list(raw.movements ?? [], '동작', 20).map(m => {
            plain(m, '동작');
            if (!MOVE_UNITS.includes(m.unit ?? '회'))
                throw new Error('동작 단위가 올바르지 않습니다.');
            return { name: str(m.name, '동작 이름', 100, true), amount: finite(m.amount, 1, 100000, '동작 수량', { nullable: true, integer: true }), unit: m.unit ?? '회', weight: finite(m.weight, 0, 1500, '동작 무게', { nullable: true }) };
        }),
    };
    if (w.type === 'interval') {
        w.workSec = finite(raw.workSec, 5, 3600, '운동 시간(초)', int);
        w.restSec = finite(raw.restSec, 0, 3600, '휴식 시간(초)', int);
    }
    if (['interval', 'pace', 'fortime'].includes(w.type))
        w.rounds = finite(raw.rounds, 1, 200, w.type === 'interval' ? '세트 수' : '라운드 수', int);
    if (w.type === 'pace' || w.type === 'amrap')
        w.minutes = finite(raw.minutes, 1, 180, '제한시간(분)', int);
    if (w.type === 'fortime' || w.type === 'cardio')
        w.minutes = finite(raw.minutes ?? 0, 0, 180, w.type === 'cardio' ? '목표 시간(분)' : '제한시간(분)', int);
    if (w.type === 'cardio')
        w.distanceM = finite(raw.distanceM ?? 0, 0, 500000, '목표 거리(m)', int);
    if (w.type === 'pace' && w.minutes * 60 / w.rounds < 10)
        throw new Error('라운드당 시간이 10초보다 짧아요. 목표 라운드를 줄여 주세요.');
    if (w.type !== 'cardio' && !w.movements.length)
        throw new Error('동작을 하나 이상 추가해 주세요.');
    return w;
}
export function validateRecord(raw) {
    const r = plain(raw, '컨디셔닝 기록'), x = plain(r.result, '컨디셔닝 결과');
    parseYmd(r.date);
    const startedAt = finite(r.startedAt, 0, 1e14, '시작 시각');
    if (!['completed', 'partial'].includes(x.status))
        throw new Error('컨디셔닝 기록 상태가 올바르지 않습니다.');
    const optional = { nullable: true };
    return {
        id: r.id == null ? uid('cond') : str(r.id, '기록 ID', 160, true), date: r.date, startedAt, endedAt: finite(r.endedAt, startedAt, 1e14, '종료 시각'),
        plan: validateWorkout(r.plan), comment: str(r.comment, '메모', 20000), manual: r.manual === true,
        result: {
            status: x.status, seconds: finite(x.seconds, 0, 86400, '운동 시간', int),
            rounds: finite(x.rounds, 0, 1000, '완료 라운드', { nullable: true, integer: true }), extraReps: finite(x.extraReps, 0, 100000, '추가 횟수', { nullable: true, integer: true }),
            distanceM: finite(x.distanceM, 0, 1000000, '거리', optional), calories: finite(x.calories, 0, 20000, '칼로리', optional), watts: finite(x.watts, 0, 3000, '평균 파워', optional),
            splits: list(x.splits ?? [], '라운드 시간', 1000).map(v => finite(v, 0, 86400000, '라운드 시간')),
        },
    };
}
function validateActive(raw) {
    const a = plain(raw, '진행 중 컨디셔닝');
    return { id: str(a.id, '기록 ID', 160, true), plan: validateWorkout(a.plan), startedAt: finite(a.startedAt, 0, 1e14, '시작 시각'), elapsedMs: finite(a.elapsedMs, 0, 1e9, '경과 시간'), taps: list(a.taps ?? [], '라운드', 1000).map(v => finite(v, 0, 1e9, '라운드 시간')), finished: a.finished === true };
}
export const emptyConditioning = () => ({ workouts: [], records: [], active: null });
export function validateConditioning(raw) {
    if (raw == null)
        return emptyConditioning();
    plain(raw, '컨디셔닝');
    const out = { workouts: list(raw.workouts ?? [], '와드', 500).map(validateWorkout), records: list(raw.records ?? [], '컨디셔닝 기록', 10000).map(validateRecord), active: raw.active == null ? null : validateActive(raw.active) };
    for (const rows of [out.workouts, out.records])
        if (new Set(rows.map(x => x.id)).size !== rows.length)
            throw new Error('컨디셔닝 ID가 중복됩니다.');
    out.records.sort((a, b) => a.startedAt - b.startedAt);
    return out;
}
/** A superset runs every movement once per set; otherwise each work interval is one set. */
export const worksPerSet = w => w.superset ? w.movements.length : 1;
/** With sides, consecutive sets alternate right/left before moving to the next movement. */
export function setLabel(w, index) {
    const m = w.movements[Math.floor(index / (w.sides ? 2 : 1)) % w.movements.length];
    return { movement: m, side: w.sides ? (index % 2 ? '왼팔' : '오른팔') : '' };
}
export function repsPerRound(w) { return w.movements.filter(m => m.unit === '회').reduce((n, m) => n + (m.amount || 0), 0); }
export function plannedSeconds(w) {
    if (w.type === 'interval')
        return w.rounds * worksPerSet(w) * (w.workSec + w.restSec) - w.restSec;
    return w.minutes ? w.minutes * 60 : null;
}
/** Segments are in ms from the start button, including the preparation countdown. */
export function buildTimeline(w) {
    const segments = [], prep = w.prepSec * 1000;
    let at = 0;
    const add = (kind, ms, index = 0) => { segments.push({ kind, start: at, end: at + ms, index }); at += ms; };
    if (prep)
        add('prep', prep);
    if (w.type === 'interval') {
        const works = w.rounds * worksPerSet(w);
        for (let i = 0; i < works; i++) {
            add('work', w.workSec * 1000, i);
            if (w.restSec && i < works - 1)
                add('rest', w.restSec * 1000, i);
        }
    }
    else if (w.type === 'pace') {
        // Edges are derived from the total so rounding never drifts.
        const total = w.minutes * 60000;
        for (let i = 0; i < w.rounds; i++)
            segments.push({ kind: 'round', start: prep + total * i / w.rounds, end: prep + total * (i + 1) / w.rounds, index: i });
        at = prep + total;
    }
    else
        add('open', (plannedSeconds(w) || MAX_OPEN_SEC) * 1000);
    return { segments, total: at, prep, openEnded: w.type !== 'interval' && !w.minutes };
}
export function buildCues(w) {
    const { segments, total, prep, openEnded } = buildTimeline(w), cues = [];
    const beeps = (at, floor) => { for (const s of [3, 2, 1]) if (at - s * 1000 >= floor) cues.push({ at: at - s * 1000, beep: 'tick' }); };
    segments.forEach((seg, i) => {
        const prev = segments[i - 1];
        if (seg.kind === 'rest') {
            beeps(seg.start, prev.start);
            cues.push({ at: seg.start, beep: 'stop', text: '휴식' });
            return;
        }
        if (seg.kind === 'prep')
            return;
        const side = seg.kind === 'work' ? setLabel(w, seg.index).side : '';
        const multi = seg.kind === 'work' && w.movements.length > 1 ? setLabel(w, seg.index).movement.name : '';
        const what = seg.kind === 'round' ? `${seg.index + 1}라운드` : [side, multi].filter(Boolean).join(' ');
        if (prev) {
            if (w.leadSec && seg.start - w.leadSec * 1000 >= prev.start)
                cues.push({ at: seg.start - w.leadSec * 1000, lead: true, text: `${w.leadSec}초 전${what ? `, ${what}` : ''}` });
            beeps(seg.start, prev.start);
        }
        cues.push({ at: seg.start, beep: 'go', text: seg.kind === 'round' ? `${what} 시작` : '시작' });
    });
    if (segments.at(-1).kind === 'open') {
        const length = total - prep;
        if (openEnded || w.type === 'cardio') {
            for (let t = 300000; t < length; t += 300000)
                cues.push({ at: prep + t, text: `${t / 60000}분 지났습니다` });
        }
        else if (length >= 240000)
            cues.push({ at: prep + length / 2, text: '절반 지났습니다' });
        if (!openEnded && length >= 120000)
            cues.push({ at: total - 60000, text: '1분 남았습니다' });
    }
    if (!openEnded)
        beeps(total, prep);
    return cues.sort((a, b) => a.at - b.at);
}
const LATE_MS = 1500; // Cues missed while the phone was locked are dropped, not replayed.
export class CondRunner {
    constructor(plan, { now = Date.now, audio, onchange = () => { }, ontick = () => { }, restore = null } = {}) {
        this.plan = validateWorkout(restore?.plan || plan);
        Object.assign(this, { now, audio, onchange, ontick });
        Object.assign(this, buildTimeline(this.plan));
        this.cues = buildCues(this.plan);
        this.id = restore?.id || uid('cond');
        this.startedAt = restore?.startedAt ?? now();
        this.baseMs = Math.min(restore?.elapsedMs || 0, this.total);
        this.since = null;
        this.taps = [...(restore?.taps || [])];
        this.finished = restore?.finished || this.baseMs >= this.total;
        this.lastMs = this.baseMs;
        this.cueIndex = this.cues.findIndex(c => c.at > this.baseMs || (!restore && c.at === 0));
        if (this.cueIndex < 0)
            this.cueIndex = this.cues.length;
        this.timer = null;
    }
    get running() { return this.since != null; }
    get elapsedMs() { return Math.min(this.total, this.baseMs + (this.since == null ? 0 : Math.max(0, this.now() - this.since))); }
    get activeMs() { return Math.max(0, this.elapsedMs - this.prep); }
    get segment() { const t = this.elapsedMs; return this.segments.find(s => t < s.end) || this.segments.at(-1); }
    get next() { return this.segments[this.segments.indexOf(this.segment) + 1] || null; }
    get segmentLeftMs() { return Math.max(0, this.segment.end - this.elapsedMs); }
    get completedSets() { const t = this.elapsedMs; return Math.floor(this.segments.filter(s => s.kind === 'work' && s.end <= t).length / worksPerSet(this.plan)); }
    /** Rounds whose slot has fully passed in a paced workout. */
    get scheduledRounds() { const t = this.elapsedMs; return this.segments.filter(s => s.kind === 'round' && s.end <= t).length; }
    get completed() {
        if (this.plan.type === 'fortime')
            return this.taps.length >= this.plan.rounds;
        if (this.plan.type === 'cardio' && !this.plan.minutes)
            return true;
        return this.elapsedMs >= this.total;
    }
    resume() {
        if (this.running || this.finished)
            return;
        this.since = this.now();
        this.tick();
        this.onchange();
    }
    pause() {
        if (!this.running)
            return;
        this.baseMs = this.elapsedMs;
        this.since = null;
        this.audio?.stop?.();
        this.onchange();
    }
    finish() {
        if (this.finished)
            return;
        this.baseMs = this.elapsedMs;
        this.since = null;
        this.finished = true;
        this.audio?.done?.();
        this.onchange();
    }
    tapRound() {
        if (!this.running || this.elapsedMs < this.prep)
            return;
        this.taps.push(this.activeMs);
        if (this.plan.type === 'fortime' && this.taps.length >= this.plan.rounds)
            this.finish();
        else
            this.onchange();
    }
    undoRound() { if (!this.finished && this.taps.length) { this.taps.pop(); this.onchange(); } }
    tick() {
        if (!this.running)
            return;
        const t = this.elapsedMs, due = [];
        while (this.cueIndex < this.cues.length && this.cues[this.cueIndex].at <= t)
            due.push(this.cues[this.cueIndex++]);
        for (const cue of due)
            if (t - cue.at <= LATE_MS)
                this.audio?.cue?.(cue);
        const changed = this.segments.some(s => s.start > this.lastMs && s.start <= t) || Math.floor(t / 30000) !== Math.floor(this.lastMs / 30000);
        this.lastMs = t;
        if (t >= this.total)
            this.finish();
        else if (changed)
            this.onchange();
        this.ontick();
    }
    snapshot() { return { id: this.id, plan: clone(this.plan), startedAt: this.startedAt, elapsedMs: Math.round(this.elapsedMs), taps: this.taps.map(Math.round), finished: this.finished }; }
    /** Defaults for the confirmation form. Paced rounds the person did not tap stay for them to enter. */
    draftRecord() {
        const type = this.plan.type, rounds = type === 'interval' ? this.completedSets : type === 'cardio' ? null : this.taps.length;
        const endedAt = Math.max(this.startedAt, this.now());
        return { id: this.id, date: ymd(new Date(this.startedAt)), startedAt: this.startedAt, endedAt, plan: clone(this.plan), comment: '', result: { status: this.completed ? 'completed' : 'partial', seconds: Math.round(this.activeMs / 1000), rounds, extraReps: null, distanceM: type === 'cardio' && this.plan.distanceM ? this.plan.distanceM : null, calories: null, watts: null, splits: this.taps.map(Math.round) } };
    }
}
export function clock(sec) { const n = Math.max(0, Math.round(sec)), hour = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = String(n % 60).padStart(2, '0'); return hour ? `${hour}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; }
const secText = s => s >= 60 && s % 60 === 0 ? `${s / 60}분` : s > 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
export function planSummary(w) {
    if (w.type === 'interval')
        return `${secText(w.workSec)} 운동 · ${w.restSec ? `${secText(w.restSec)} 휴식` : '휴식 없음'} · ${w.superset ? `슈퍼세트 ${w.movements.length}동작 × ` : ''}${w.rounds}세트${w.sides ? ` (한 팔 ${w.rounds % 2 ? `${Math.ceil(w.rounds / 2)}/${Math.floor(w.rounds / 2)}` : w.rounds / 2}세트)` : ''}`;
    if (w.type === 'pace')
        return `${w.minutes}분 · 목표 ${w.rounds}라운드 · 라운드당 ${secText(Math.round(w.minutes * 60 / w.rounds))}`;
    if (w.type === 'amrap')
        return `${w.minutes}분 동안 최대 라운드`;
    if (w.type === 'fortime')
        return `${w.rounds}라운드 기록 재기${w.minutes ? ` · 제한 ${w.minutes}분` : ''}`;
    return [w.minutes ? `${w.minutes}분` : '', w.distanceM ? `${w.distanceM.toLocaleString('ko-KR')}m` : ''].filter(Boolean).join(' · ') || '시간 제한 없음';
}
/** Average pace in the unit people use for that activity; null until both time and distance are known. */
export function paceOf(w, seconds, distanceM) {
    if (w.type !== 'cardio' || !(seconds > 0) || !(distanceM > 0))
        return null;
    if (['러닝', '트레드밀'].includes(w.machine))
        return { value: clock(seconds / distanceM * 1000), unit: '/km' };
    if (['로잉머신', '스키에르그'].includes(w.machine))
        return { value: clock(seconds / distanceM * 500), unit: '/500m' };
    return { value: (distanceM / seconds * 3.6).toFixed(1), unit: 'km/h' };
}
/** A record typed in afterwards. Unknown results stay empty; only the planned length is prefilled. */
export function manualRecord(plan) {
    const w = validateWorkout(plan);
    return { id: uid('cond'), plan: w, comment: '', manual: true, result: { status: 'completed', seconds: plannedSeconds(w), rounds: null, extraReps: null, distanceM: null, calories: null, watts: null, splits: [] } };
}
/** Manual times use local noon, like manual strength records. */
export function completeManual(record, date) {
    const startedAt = parseYmd(date).setHours(12, 0, 0, 0), { plan: w, result: x } = record;
    const short = ['interval', 'fortime'].includes(w.type) && x.rounds != null && x.rounds < w.rounds;
    return validateRecord({ ...record, date, startedAt, endedAt: startedAt + x.seconds * 1000, result: { ...x, status: short ? 'partial' : 'completed' } });
}
export function resultSummary(record) {
    const { plan: w, result: r } = record, parts = [];
    if (w.type === 'interval')
        parts.push(`${r.rounds ?? 0}/${w.rounds}세트`);
    else if (w.type !== 'cardio' && r.rounds != null)
        parts.push(`${r.rounds}라운드${r.extraReps ? ` + ${r.extraReps}회` : ''}${w.type === 'pace' ? ` (목표 ${w.rounds})` : ''}`);
    parts.push(clock(r.seconds));
    if (r.distanceM)
        parts.push(`${(r.distanceM / 1000).toFixed(2)}km`);
    const pace = paceOf(w, r.seconds, r.distanceM);
    if (pace)
        parts.push(`${pace.value}${pace.unit}`);
    if (r.calories)
        parts.push(`${Math.round(r.calories)}kcal`);
    if (r.status === 'partial')
        parts.push('일부 진행');
    return parts.join(' · ');
}
/** Bests compare only identical workouts of the same length. */
export function conditioningBests(records) {
    const best = new Map();
    for (const rec of records) {
        const { plan: w, result: r } = rec;
        let score, key;
        if (w.type === 'pace' || w.type === 'amrap') {
            score = (r.rounds || 0) * 100000 + (r.extraReps || 0);
            key = `rounds|${w.minutes}|${w.movements.map(m => `${m.name}:${m.amount}${m.unit}:${m.weight ?? ''}`).join(',')}`;
        }
        else if (w.type === 'fortime' && r.status === 'completed') {
            score = -r.seconds;
            key = `time|${w.rounds}|${w.movements.map(m => `${m.name}:${m.amount}${m.unit}:${m.weight ?? ''}`).join(',')}`;
        }
        else if (w.type === 'cardio' && r.distanceM) {
            score = r.distanceM;
            key = `distance|${w.machine}`;
        }
        else
            continue;
        if (!score)
            continue;
        if (!best.has(key) || score > best.get(key).score)
            best.set(key, { score, record: rec });
    }
    return [...best.values()].map(x => x.record).sort((a, b) => b.startedAt - a.startedAt);
}

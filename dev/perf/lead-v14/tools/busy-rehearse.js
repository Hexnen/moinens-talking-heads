globalThis.__waitStep = 'rehearse';
const SW = await import('/modules/moinens-talking-heads/scripts/spectacle/stand-warm.mjs');
const PL = await import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs');
const PI = await import('/modules/moinens-talking-heads/dev/perf-intro.mjs?v=' + Date.now());
// wait for the warm-up's first pass to begin, then let it do one picture, then start a show in the middle of it
const WAITSTEP = globalThis.__waitStep ?? null;
for (let i = 0; i < 1500 && !(WAITSTEP ? SW.standWarmStats().log.some((e) => e.step === WAITSTEP) : SW.standWarmStats().log.length); i++) await new Promise(r => setTimeout(r, 4));
const firstPiece = SW.standWarmStats().log[0]?.at ?? null;
const tPlay = performance.now();
const busyAt = [];
const iv = setInterval(() => busyAt.push([Math.round(performance.now()), PL.busyMs(), PL.showing()]), 100);
const r = await PI.run('Actor.knhHuSIpHh1NpibN', 'cut-in', { here: true });
const tEnd = performance.now();
clearInterval(iv);
for (let i = 0; i < 100 && SW.standWarmStats().running; i++) await new Promise(r => setTimeout(r, 200));
const st = SW.standWarmStats();
const busyFrom = busyAt.find(b => b[1] > 0)?.[0] ?? null, busyTo = [...busyAt].reverse().find(b => b[1] > 0)?.[0] ?? null;
const during = st.log.filter(e => e.at >= tPlay && e.at <= tEnd);
return { waitStep: WAITSTEP, firstPiece, tPlay: Math.round(tPlay), tEnd: Math.round(tEnd), busyFrom, busyTo, piecesDuringShow: during, piecesTotal: st.log.length, passes: st.passes, done: st.done.length, leadSpikes: r.spikes.filter(s => s.ph === 'lead'), showMax: r.all.max, log: st.log.map(e => [e.at, e.u.slice(0, 14), e.step, e.ms]) };

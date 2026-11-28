const old = game.actors.getName('ZZ Lead Perf'); if (old) await old.delete();
const src = game.actors.get('FtxZl2ve7PGup6Gj'); const d = src.toObject(); delete d._id; d.name = 'ZZ Lead Perf';
d.flags['moinens-talking-heads'].art.introPose = 'moinens-talking-heads/poses/zz-leadperf-omni.png';
d.flags['moinens-talking-heads'].intro = { title: 'Envoy of the Empire', quote: 'This world is under our protection now. Kneel, and you will live.' };
d.ownership = { default: 0, 'XJbraxXKRMSwbvG5': 2 };
const a = await Actor.create(d);
const prevLen = game.settings.get('moinens-talking-heads', 'introLength');
await game.settings.set('moinens-talking-heads', 'introLength', 4500);
return { uuid: a.uuid, pose: a.getFlag('moinens-talking-heads', 'art').introPose, prevLen, len: game.settings.get('moinens-talking-heads', 'introLength'),
  users: game.users.map(u => [u.id, u.name, u.isGM]), posed: game.actors.filter(x => x.getFlag('moinens-talking-heads', 'art')?.introPose).map(x => [x.name, x.getFlag('moinens-talking-heads', 'art').introPose, x.hasPlayerOwner]),
  scene: canvas.scene?.name, tokens: canvas.tokens.placeables.map(t => [t.name, t.actor?.id]) };

const P = await import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs');
const a = game.actors.getName('ZZ Lead Perf'); if (a) await a.delete();
await game.settings.set('moinens-talking-heads', 'introLength', 3000);
await game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {});
return [game.actors.getName('ZZ Lead Perf')?.id ?? null, game.settings.get('moinens-talking-heads', 'introLength'), JSON.stringify(game.settings.get('moinens-talking-heads', P.SHOW_SETTING))];

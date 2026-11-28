const P = await import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs');
await game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {});
return JSON.stringify(game.settings.get('moinens-talking-heads', P.SHOW_SETTING));

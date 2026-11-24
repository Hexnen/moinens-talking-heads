export const MODULE_ID = "moinens-talking-heads";
export const STAGE_SETTING = "stage";
export const QUERY_OP = `${MODULE_ID}.op`;
export const SOCKET = `module.${MODULE_ID}`;
export const STATE_VERSION = 1;
/** Limits that keep one setting write small and a bad caller harmless. */
export const LIMITS = Object.freeze({ entries: 24, name: 80, path: 400, emotion: 40 });
export const COMBAT_VIEWS = Object.freeze(["thumbs", "full", "hidden"]);

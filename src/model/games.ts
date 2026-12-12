import { paramsCs2, paramsCsgo } from '../game-data/params.ts';
import type { Params } from '../game-data/params.ts';
import { Cs2Punch } from './punch-cs2.ts';
import { CsgoPunch } from './punch-csgo.ts';
import type { PunchModel } from './punch.ts';

export type Game = 'cs2' | 'csgo';

export interface GameModel {
  name: Game;
  label: string;
  params: Params;
  newPunch(): PunchModel;
}

export const GAMES: Record<Game, GameModel> = {
  cs2: {
    name: 'cs2',
    label: 'CS2',
    params: paramsCs2,
    newPunch: () => new Cs2Punch(),
  },
  csgo: {
    name: 'csgo',
    label: 'CS:GO',
    params: paramsCsgo,
    newPunch: () => new CsgoPunch(64),
  },
};

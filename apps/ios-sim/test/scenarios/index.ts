// Every automated scenario, in guide order.
import type { Scenario } from '../../src/scenario.ts';
import { I1, I6, I7, I8, I9 } from './brush.ts';
import { L4, L5, L9 } from './large.ts';
import { I5 } from './masks.ts';
import { I15 } from './polyline.ts';
import { I13, I16, I17, I18, I3 } from './touch.ts';

export const SCENARIOS: readonly Scenario[] = [
  I1,
  I3,
  I5,
  I6,
  I7,
  I8,
  I9,
  I13,
  I15,
  I16,
  I17,
  I18,
  L4,
  L5,
  L9,
];

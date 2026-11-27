// Los 12 nodos básicos (docs/12 §8). El catálogo generado está en el subpath `./catalog.json`.
import type { AnyNodeType } from '@nodeinfinite/node-sdk';

import { httpRequest } from './actions/http-request';
import { sendEmail } from './actions/send-email';
import { setFields } from './data/set-fields';
import { approval } from './human/approval';
import { humanTask } from './human/human-task';
import { condition } from './logic/condition';
import { merge } from './logic/merge';
import { switchNode } from './logic/switch';
import { wait } from './logic/wait';
import { manualTrigger } from './triggers/manual-trigger';
import { schedule } from './triggers/schedule';
import { webhook } from './triggers/webhook';

export {
  approval,
  condition,
  httpRequest,
  humanTask,
  manualTrigger,
  merge,
  schedule,
  sendEmail,
  setFields,
  switchNode,
  wait,
  webhook,
};

export const coreNodeTypes: readonly AnyNodeType[] = Object.freeze([
  manualTrigger,
  webhook,
  schedule,
  condition,
  switchNode,
  merge,
  wait,
  humanTask,
  approval,
  httpRequest,
  sendEmail,
  setFields,
]);

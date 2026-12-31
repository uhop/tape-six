import {readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import process from 'node:process';
import {setTimeout} from 'node:timers/promises';

const folder = process.env.READY_FOLDER;

export const ready = name => writeFileSync(join(folder, name), '');

export const allReady = async count => {
  while (readdirSync(folder).length < count) await setTimeout(20);
};

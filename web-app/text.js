import {formatNumber} from '../src/utils/formatters.js';

export const plural = (n, word) => formatNumber(n) + ' ' + word + (n === 1 ? '' : 's');

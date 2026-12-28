import { expect, test } from 'vitest';
import { clock, toSrt, toTxt } from '../public/format.js';

const segments = [
  { start: 0, end: 1500, text: ' Kia ora. ' },
  { start: 1500, end: 2000, text: '  ' },
  { start: 3661042, end: 3662000, text: 'Second\nline' },
];

test('clock shows hours only when needed', () => {
  expect(clock(6999)).toBe('0:06');
  expect(clock(3661000)).toBe('1:01:01');
});

test('txt has one line per spoken segment', () => {
  expect(toTxt(segments)).toBe('Kia ora.\nSecond line\n');
});

test('srt skips blanks and keeps numbering continuous', () => {
  expect(toSrt(segments)).toBe(
    '1\n00:00:00,000 --> 00:00:01,500\nKia ora.\n\n2\n01:01:01,042 --> 01:01:02,000\nSecond line\n',
  );
});

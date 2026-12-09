import { expect, it } from 'vitest';
import { stepStates } from './steps.ts';

const s = (file: boolean, plate: boolean, downloaded: boolean, reading = false) => stepStates({ file, plate, downloaded, reading });

it('avanza paso a paso: el primero sin hacer es el actual', () => {
  expect(s(false, false, false)).toEqual(['current', 'pending', 'pending', 'pending']);
  expect(s(true, false, false)).toEqual(['done', 'current', 'pending', 'pending']);
  expect(s(true, true, false)).toEqual(['done', 'done', 'current', 'pending']);
  expect(s(true, true, true, true)).toEqual(['done', 'done', 'done', 'current']);
});

it('una placa desactualizada (campos tocados) devuelve al paso 2 aunque se hubiera descargado', () => {
  expect(s(true, false, true, true)).toEqual(['done', 'current', 'pending', 'pending']);
});

it('sin archivo y con placa para leer (enlace o placa guardada): el actual es el 4', () => {
  expect(s(false, false, false, true)).toEqual(['pending', 'pending', 'pending', 'current']);
});

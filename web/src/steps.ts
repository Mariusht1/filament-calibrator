// Barra de los cuatro pasos: qué está hecho, cuál toca y cuáles faltan. Sin DOM, para probarlo.
export type StepState = 'done' | 'current' | 'pending';

/**
 * `file`: hay un archivo leído; `plate`: la placa mostrada es válida y refleja los campos; `downloaded`: se ha descargado
 * esa placa; `reading`: hay una placa para leer en el paso 4. Sin archivo y con placa para leer (abierta desde un enlace o
 * guardada), el paso actual es el 4: los demás quedan pendientes, porque no se han hecho en esta visita.
 */
export function stepStates(s: { file: boolean; plate: boolean; downloaded: boolean; reading: boolean }): StepState[] {
  const done = [s.file, s.file && s.plate, s.file && s.plate && s.downloaded, false];
  const current = !s.file && s.reading ? 3 : done.indexOf(false);
  return done.map((d, i) => (i === current ? 'current' : d ? 'done' : 'pending'));
}

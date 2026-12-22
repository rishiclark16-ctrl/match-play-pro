import qrcode from 'qrcode-generator';

/** Opens Social → Friends with the code filled in (scan with the iPhone camera). */
export const addFriendLink = (code: string) => `matchgolf://social?tab=friends&add=${encodeURIComponent(code.trim().toUpperCase())}`;

/** The QR as rows of dark runs ([start, length]), so it draws as a few Views. */
export function qrRows(text: string): { size: number; rows: [number, number][][] } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const rows = Array.from({ length: size }, (_, y) => {
    const runs: [number, number][] = [];
    for (let x = 0; x < size; x++) {
      if (!qr.isDark(y, x)) continue;
      const last = runs[runs.length - 1];
      if (last && last[0] + last[1] === x) last[1]++; else runs.push([x, 1]);
    }
    return runs;
  });
  return { size, rows };
}

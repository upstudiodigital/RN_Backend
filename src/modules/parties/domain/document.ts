// Verifica formato/DV; não consulta situação cadastral ou titularidade na Receita.
function digit(value: string, weights: number[]) {
  const rest = [...value].reduce((sum, character, i) => sum + (character.charCodeAt(0) - 48) * weights[i], 0) % 11;
  return rest < 2 ? '0' : String(11 - rest);
}
export function validDocument(document: string, type: 'INDIVIDUAL' | 'COMPANY'): boolean {
  if (/^(.)\1+$/.test(document)) return false;
  if (type === 'INDIVIDUAL') {
    if (!/^\d{11}$/.test(document)) return false;
    const first = digit(document.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const second = digit(document.slice(0, 9) + first, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return document.endsWith(first + second);
  }
  if (!/^[A-Z0-9]{12}\d{2}$/.test(document)) return false;
  const first = digit(document.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = digit(document.slice(0, 12) + first, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return document.endsWith(first + second);
}

/**
 * Form layout rule: every form lays its fields out three to a row, with no section headings
 * between them. The submit (or save) button takes the cell after the last field: when that cell
 * is the 3rd, 6th, 9th, 12th... of the grid it sits there in one column, closing its row;
 * anywhere else it takes the whole row of its own.
 */
export const FORM_COLUMNS = 3;

/** 'one' or 'full': how wide the submit cell is after `fieldCells` cells of fields. */
export function submitSpan(fieldCells, columns = FORM_COLUMNS) {
  return (fieldCells + 1) % columns === 0 ? 'one' : 'full';
}

/** The class the submit cell wears: `form-submit--one` or `form-submit--full`. */
export function submitCellClass(fieldCells, columns = FORM_COLUMNS) {
  return `form-submit form-submit--${submitSpan(fieldCells, columns)}`;
}

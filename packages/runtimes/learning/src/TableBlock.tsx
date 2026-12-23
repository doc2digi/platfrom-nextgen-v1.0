import { useState, type ClipboardEvent } from 'react';
import './tableBlock.css';

const maxRows = 30;
const maxColumns = 8;
const maxCellLength = 300;
const starterRows = [['', '', ''], ['', '', ''], ['', '', '']];
export const starterTable = JSON.stringify(starterRows);

export function parseTable(value: string): string[][] | null {
  try {
    const rows: unknown = JSON.parse(value);
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > maxRows) return null;
    const width = Array.isArray(rows[0]) ? rows[0].length : 0;
    return width > 0 && width <= maxColumns && rows.every(row =>
      Array.isArray(row) && row.length === width &&
      row.every(cell => typeof cell === 'string' && cell.length <= maxCellLength)) ? rows : null;
  } catch { return null; }
}

export function TableBlock({ value }: { value: string }) {
  const rows = parseTable(value);
  if (!rows) return null;
  return <div className="cv-table-scroll" tabIndex={0} role="region" aria-label="Lesson table">
    <table className="cv-simple-table" style={{ minWidth: rows[0].length * 120 }}>
      <thead><tr>{rows[0].map((cell, column) => <th key={column} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{rows.slice(1).map((row, index) => <tr key={index}>
        {row.map((cell, column) => <td key={column}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function TableEditor({ value, change, select, firstCellRef }: {
  value: string; change: (value: string) => void; select: () => void;
  firstCellRef: (element: HTMLTextAreaElement | null) => void;
}) {
  const rows = parseTable(value) ?? starterRows;
  const [current, setCurrent] = useState({ row: 0, column: 0 });
  const [pasteError, setPasteError] = useState('');
  const width = rows[0].length;
  const selectedRow = Math.min(current.row, rows.length - 1);
  const selectedColumn = Math.min(current.column, width - 1);

  function save(next: string[][]) {
    setPasteError('');
    change(JSON.stringify(next));
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>, row: number, column: number) {
    const text = event.clipboardData.getData('text/plain');
    if (!text.includes('\t')) return;
    event.preventDefault();
    const pasted = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t'));
    const height = Math.max(rows.length, row + pasted.length);
    const newWidth = pasted.reduce((maximum, line) => Math.max(maximum, column + line.length), width);
    if (height > maxRows || newWidth > maxColumns || pasted.some(line => line.some(cell => cell.length > maxCellLength))) {
      setPasteError('Paste up to 30 rows and 8 columns, with up to 300 characters per cell.');
      return;
    }
    save(Array.from({ length: height }, (_, y) => Array.from({ length: newWidth }, (_, x) =>
      pasted[y - row]?.[x - column] ?? rows[y]?.[x] ?? '')));
  }

  function cellInput(cell: string, row: number, column: number) {
    const label = row === 0 ? 'Header ' + (column + 1) : 'Row ' + row + ', column ' + (column + 1);
    return <textarea ref={row === 0 && column === 0 ? firstCellRef : undefined}
      aria-label={label} placeholder={row === 0 ? label : undefined}
      rows={1} maxLength={maxCellLength} value={cell}
      onFocus={() => { setCurrent({ row, column }); select(); }}
      onPaste={event => paste(event, row, column)}
      onChange={event => save(rows.map((line, y) => y === row
        ? line.map((text, x) => x === column ? event.target.value : text) : line))}/>;
  }

  return <div className="cv-table-editor">
    <div className="cv-table-controls" role="group" aria-label="Table actions">
      <button type="button" disabled={rows.length >= maxRows} onClick={() => save([...rows, Array<string>(width).fill('')])}>Add row</button>
      <button type="button" disabled={width >= maxColumns} onClick={() => save(rows.map(row => [...row, '']))}>Add column</button>
      <button type="button" disabled={!selectedRow || rows.length === 2} onClick={() => {
        save(rows.filter((_, index) => index !== selectedRow));
        setCurrent({ row: Math.min(selectedRow, rows.length - 2), column: selectedColumn });
      }}>Remove row</button>
      <button type="button" disabled={width === 1} onClick={() => {
        save(rows.map(row => row.filter((_, index) => index !== selectedColumn)));
        setCurrent({ row: selectedRow, column: Math.min(selectedColumn, width - 2) });
      }}>Remove column</button>
    </div>
    {pasteError && <p role="alert">{pasteError}</p>}
    <div className="cv-table-scroll">
      <table className="cv-simple-table" aria-label="Edit lesson table" style={{ minWidth: width * 120 }}>
        <thead><tr>{rows[0].map((cell, column) => <th key={column} scope="col">{cellInput(cell, 0, column)}</th>)}</tr></thead>
        <tbody>{rows.slice(1).map((row, index) => <tr key={index}>
          {row.map((cell, column) => <td key={column}>{cellInput(cell, index + 1, column)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

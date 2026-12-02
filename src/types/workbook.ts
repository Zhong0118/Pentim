export interface SheetCell {
  address: string;
  column: number;
  type: 'text' | 'number' | 'boolean' | 'date' | 'error' | 'formula';
  value: string;
}

export interface SheetRow {
  number: number;
  cells: SheetCell[];
}

export interface WorkbookSheet {
  name: string;
  sourceLines?: string[];
  rows: SheetRow[];
}

import {
  CellStyleModule,
  ClientSideRowModelModule,
  ClientSideRowModelApiModule,
  ColumnApiModule,
  ColumnAutoSizeModule,
  LocaleModule,
  RenderApiModule,
  RowApiModule,
  ScrollApiModule,
  TooltipModule,
} from 'ag-grid-community'

// Core supplies header moving/resizing, sort, keyboard navigation and column pinning.
// These additional modules supply the comparison styling, view axes and navigation APIs.
export const diffGridModules = [
  ClientSideRowModelModule,
  ClientSideRowModelApiModule,
  ColumnApiModule,
  RowApiModule,
  ScrollApiModule,
  RenderApiModule,
  CellStyleModule,
  ColumnAutoSizeModule,
  TooltipModule,
  LocaleModule,
]

// API pública de la conversión del tablero (docs/12-vista-tecnica.md §9.10 y §10.13).
export {
  ConvertElementDialog,
  suggestionReason,
  type ConversionHistory,
  type ConvertElementDialogProps,
} from './ConvertElementDialog';
export { convertElementToNode, firstLineOf } from './convert-element';
export {
  StepStatusStore,
  type BoardHistory,
  type BoardStepActions,
  type BoardStepsApi,
  type StepBadgeInfo,
  type StepCoverage,
} from './step-status-store';
export { useBoardConversion, type BoardConversion } from './use-board-conversion';

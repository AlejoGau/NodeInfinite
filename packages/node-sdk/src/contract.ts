import {
  ERROR_PORT,
  NODE_TYPE_PATTERN,
  PORT_NAME_PATTERN,
  nodeDisplaySchema,
  portsDescriptorSchema,
  type ObjectParameterSchema,
  type ParameterSchema,
} from '@nodeinfinite/contracts';

import {
  isDynamicOutput,
  parametersToDialect,
  toCatalogNodeType,
  toPortsDescriptor,
  type CatalogBuildIssue,
} from './catalog';
import { isDynamicPorts, type AnyNodeType, type PortsDefinition } from './define-node';

export type ContractIssue = { readonly type: string; readonly code: string; readonly detail: string };

export const CONTRACT_ISSUE_CODES = [
  'CONTRACT_TYPE_NAME',
  'CONTRACT_VERSION',
  'CONTRACT_DISPLAY',
  'CONTRACT_KEYWORDS_TOO_FEW',
  'CONTRACT_KEYWORD_NOT_LOWERCASE',
  'CONTRACT_KEYWORD_DUPLICATE',
  'CONTRACT_PORT_NAME',
  'CONTRACT_PORT_DUPLICATE',
  'CONTRACT_PORT_RESERVED',
  'CONTRACT_DYNAMIC_PORTS',
  'CONTRACT_FIELD_TITLE',
  'CONTRACT_SHOW_WHEN_FIELD',
  'CONTRACT_RESERVED_NAME',
  'CONTRACT_PARAMETERS_DIALECT',
  'CONTRACT_OUTPUT_DIALECT',
] as const;
export type ContractIssueCode = (typeof CONTRACT_ISSUE_CODES)[number];

export const MIN_KEYWORDS = 3;
/** Nombres que rompen objetos JS o Y.Map: ni parámetros ni credenciales se pueden llamar así. */
const RESERVED_NAMES: ReadonlySet<string> = new Set(['constructor', '__proto__', 'prototype']);

type IssueSink = (code: ContractIssueCode, detail: string) => void;

function checkKeywords(keywords: readonly string[], report: IssueSink): void {
  if (keywords.length < MIN_KEYWORDS) {
    report(
      'CONTRACT_KEYWORDS_TOO_FEW',
      `Tiene ${keywords.length} keywords; hacen falta al menos ${MIN_KEYWORDS}.`,
    );
  }
  const seen = new Set<string>();
  for (const keyword of keywords) {
    if (keyword !== keyword.toLowerCase()) report('CONTRACT_KEYWORD_NOT_LOWERCASE', keyword);
    if (seen.has(keyword)) report('CONTRACT_KEYWORD_DUPLICATE', keyword);
    seen.add(keyword);
  }
}

function checkPorts(side: 'inputs' | 'outputs', ports: PortsDefinition, report: IssueSink): void {
  const fixed = isDynamicPorts(ports) ? [...(ports.before ?? []), ...(ports.after ?? [])] : ports;
  const seen = new Set<string>();
  for (const { name } of fixed) {
    if (!PORT_NAME_PATTERN.test(name)) report('CONTRACT_PORT_NAME', `${side}: ${name}`);
    if (name === ERROR_PORT)
      report('CONTRACT_PORT_RESERVED', `${side}: "${ERROR_PORT}" lo agrega onError 'continue'.`);
    if (seen.has(name)) report('CONTRACT_PORT_DUPLICATE', `${side}: ${name}`);
    seen.add(name);
  }
}

function propertyOf(object: ObjectParameterSchema, name: string): ParameterSchema | undefined {
  return Object.hasOwn(object.properties, name) ? object.properties[name] : undefined;
}

/** Los puertos dinámicos apuntan a una lista de objetos con nameField (autoId) y labelField. */
function checkDynamicPorts(
  side: 'inputs' | 'outputs',
  ports: PortsDefinition,
  parameters: ObjectParameterSchema,
  report: IssueSink,
): void {
  if (!isDynamicPorts(ports)) return;
  const descriptor = portsDescriptorSchema.safeParse(toPortsDescriptor(ports));
  if (!descriptor.success) {
    report('CONTRACT_DYNAMIC_PORTS', `${side}: el descriptor no es válido (prefix, etiquetas o maxPorts).`);
  }
  const list = propertyOf(parameters, ports.fromParameter);
  if (list?.type !== 'array' || list.items.type !== 'object') {
    report('CONTRACT_DYNAMIC_PORTS', `${side}: "${ports.fromParameter}" no es una lista de objetos.`);
    return;
  }
  const nameField = propertyOf(list.items, ports.nameField);
  if (nameField?.type !== 'string' || nameField['x-ui']?.autoId !== true) {
    report('CONTRACT_DYNAMIC_PORTS', `${side}: "${ports.nameField}" tiene que ser un texto con autoId.`);
  }
  if (propertyOf(list.items, ports.labelField) === undefined) {
    report('CONTRACT_DYNAMIC_PORTS', `${side}: falta el campo "${ports.labelField}" en los ítems.`);
  }
}

/** Todo campo tiene title; showWhen apunta a un hermano; ningún nombre es reservado. */
function checkFields(object: ObjectParameterSchema, path: string, report: IssueSink): void {
  for (const [name, schema] of Object.entries(object.properties)) {
    const fieldPath = path === '' ? name : `${path}.${name}`;
    if (RESERVED_NAMES.has(name)) report('CONTRACT_RESERVED_NAME', `Parámetro "${fieldPath}".`);
    if (schema.title === undefined || schema.title.trim() === '') report('CONTRACT_FIELD_TITLE', fieldPath);
    const showWhen = schema['x-ui']?.showWhen;
    if (showWhen && !Object.hasOwn(object.properties, showWhen.field)) {
      report('CONTRACT_SHOW_WHEN_FIELD', `${fieldPath}: no hay un campo hermano "${showWhen.field}".`);
    }
    if (schema.type === 'object') checkFields(schema, fieldPath, report);
    if (schema.type === 'array' && schema.items.type === 'object')
      checkFields(schema.items, `${fieldPath}[]`, report);
  }
}

function reportDialectIssues(issues: readonly CatalogBuildIssue[], report: IssueSink): void {
  for (const issue of issues) {
    if (issue.code === 'PARAMETERS_NOT_REPRESENTABLE') report('CONTRACT_PARAMETERS_DIALECT', issue.detail);
    if (issue.code === 'PARAMETERS_OUTSIDE_DIALECT')
      report('CONTRACT_PARAMETERS_DIALECT', issue.paths.join(', '));
    if (issue.code === 'OUTPUT_OUTSIDE_DIALECT') report('CONTRACT_OUTPUT_DIALECT', issue.paths.join(', '));
  }
}

/** La salida dinámica (Definir campos) apunta a una lista de objetos con nameField. */
function checkDynamicOutput(
  definition: AnyNodeType,
  parameters: ObjectParameterSchema,
  report: IssueSink,
): void {
  if (definition.output === undefined || !isDynamicOutput(definition.output)) return;
  const { fromParameter, nameField } = definition.output;
  const list = propertyOf(parameters, fromParameter);
  if (
    list?.type !== 'array' ||
    list.items.type !== 'object' ||
    propertyOf(list.items, nameField) === undefined
  ) {
    report('CONTRACT_OUTPUT_DIALECT', `"${fromParameter}" no es una lista de objetos con "${nameField}".`);
  }
}

/**
 * Verifica: el tipo cumple NODE_TYPE_PATTERN; version ≥ 1; display completo; al menos 3 keywords, en minúscula y sin
 * repetidos; puertos estáticos únicos, que cumplen PORT_NAME_PATTERN y no se llaman "error"; los puertos dinámicos
 * apuntan a una lista de objetos con nameField (autoId) y labelField; todo campo tiene title; parameters y output
 * dentro del dialecto. Suma: showWhen apunta a un hermano y ningún parámetro ni credencial usa un nombre reservado.
 */
export function checkNodeContract(definition: AnyNodeType): ContractIssue[] {
  const issues: ContractIssue[] = [];
  const report: IssueSink = (code, detail) => issues.push({ type: definition.type, code, detail });

  if (!NODE_TYPE_PATTERN.test(definition.type)) report('CONTRACT_TYPE_NAME', definition.type);
  if (!Number.isInteger(definition.version) || definition.version < 1) {
    report('CONTRACT_VERSION', String(definition.version));
  }
  const display = nodeDisplaySchema.safeParse(definition.display);
  if (!display.success) {
    report('CONTRACT_DISPLAY', display.error.issues.map((issue) => issue.path.join('.')).join(', '));
  }
  checkKeywords(definition.display.keywords, report);

  if (definition.kind === 'node') checkPorts('inputs', definition.inputs, report);
  checkPorts('outputs', definition.outputs, report);

  for (const credential of definition.credentials ?? []) {
    if (RESERVED_NAMES.has(credential.name))
      report('CONTRACT_RESERVED_NAME', `Credencial "${credential.name}".`);
  }

  const parameters = parametersToDialect(definition);
  if (parameters.ok) {
    checkFields(parameters.value, '', report);
    if (definition.kind === 'node') checkDynamicPorts('inputs', definition.inputs, parameters.value, report);
    checkDynamicPorts('outputs', definition.outputs, parameters.value, report);
    checkDynamicOutput(definition, parameters.value, report);
  }

  const catalog = toCatalogNodeType(definition);
  if (!catalog.ok) reportDialectIssues(catalog.error, report);

  return issues;
}

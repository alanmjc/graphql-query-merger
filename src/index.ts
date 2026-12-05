import {
  assertName,
  Kind,
  parse,
  print,
  visit,
  type DocumentNode,
  type FragmentDefinitionNode,
  type OperationDefinitionNode,
  type OperationTypeNode,
  type SelectionNode,
  type VariableDefinitionNode,
} from 'graphql';

type Variables = Record<string, unknown>;

interface MergedDocument {
  document: DocumentNode;
  variables: Variables;
}

function renameVariablesAndFragments(
  document: DocumentNode,
  operation: OperationDefinitionNode,
  variables: Variables,
  uniqueId: number,
): MergedDocument {
  const variableNames = new Map(
    (operation.variableDefinitions ?? []).map(({ variable }) => [
      variable.name.value,
      `${variable.name.value}_${uniqueId}`,
    ]),
  );
  const fragments = document.definitions.filter(
    (definition): definition is FragmentDefinitionNode =>
      definition.kind === Kind.FRAGMENT_DEFINITION,
  );
  const fragmentNames = new Map(
    fragments.map(({ name }) => [name.value, `${name.value}_${uniqueId}`]),
  );
  if (variableNames.size !== (operation.variableDefinitions ?? []).length) {
    throw new Error('Duplicate variable definition in the provided operation.');
  }
  if (fragmentNames.size !== fragments.length) {
    throw new Error('Duplicate fragment definition in the provided document.');
  }
  const definedNames = new Set(variableNames.values());

  const renamedDocument = visit(document, {
    [Kind.VARIABLE](node) {
      const name = variableNames.get(node.name.value);
      if (!name) {
        throw new Error(`Variable "$${node.name.value}" is not defined in the operation.`);
      }
      return { ...node, name: { ...node.name, value: name } };
    },
    [Kind.FRAGMENT_DEFINITION](node) {
      const name = fragmentNames.get(node.name.value);
      return name ? { ...node, name: { ...node.name, value: name } } : undefined;
    },
    [Kind.FRAGMENT_SPREAD](node) {
      const name = fragmentNames.get(node.name.value);
      if (!name) {
        throw new Error(`Fragment "${node.name.value}" is not defined in the document.`);
      }
      return { ...node, name: { ...node.name, value: name } };
    },
  });

  const entries = Object.entries(variables).map(([name, value]) => [
    variableNames.get(name) ?? name,
    value,
  ] as const);
  if (
    new Set(entries.map(([name]) => name)).size !== entries.length ||
    Object.keys(variables).some(
      (name) => !variableNames.has(name) && definedNames.has(name),
    )
  ) {
    throw new Error('Variable names collide after renaming.');
  }

  return { document: renamedDocument, variables: Object.fromEntries(entries) };
}

class GraphQLQueryMerger {
  private readonly operationName: string;
  private readonly documents: MergedDocument[] = [];
  private readonly variableNames = new Set<string>();
  private operationType: OperationTypeNode | null = null;

  constructor(operationName: string) {
    if (operationName) assertName(operationName);
    this.operationName = operationName;
  }

  push(document: string | DocumentNode, variables: Variables = {}): this {
    const parsedDocument = typeof document === 'string' ? parse(document) : document;
    const operations = parsedDocument.definitions.filter(
      (definition): definition is OperationDefinitionNode =>
        definition.kind === Kind.OPERATION_DEFINITION,
    );

    if (operations.length === 0) {
      throw new Error('No operation definition found in the provided document.');
    }
    if (operations.length > 1) {
      throw new Error('Cannot merge a document containing multiple operations.');
    }

    const operation = operations[0];
    if (operation.directives?.length) {
      throw new Error('Cannot merge an operation with directives.');
    }
    if (this.operationType && this.operationType !== operation.operation) {
      throw new Error(
        `Cannot merge different operation types: ${this.operationType} and ${operation.operation}.`,
      );
    }
    if (this.operationType === 'subscription') {
      throw new Error('Cannot merge multiple subscription operations.');
    }

    const renamed = renameVariablesAndFragments(
      parsedDocument,
      operation,
      variables,
      this.documents.length + 1,
    );
    const names = new Set([
      ...Object.keys(renamed.variables),
      ...(operation.variableDefinitions ?? []).map(
        ({ variable }) => `${variable.name.value}_${this.documents.length + 1}`,
      ),
    ]);
    for (const name of names) {
      if (this.variableNames.has(name)) {
        throw new Error(`Variable name "${name}" collides with an existing variable.`);
      }
    }

    this.operationType = operation.operation;
    this.documents.push(renamed);
    for (const name of names) {
      this.variableNames.add(name);
    }
    return this;
  }

  get query(): DocumentNode {
    if (!this.operationType) {
      throw new Error('Cannot create a query without an operation.');
    }

    const variableDefinitions: VariableDefinitionNode[] = [];
    const selections: SelectionNode[] = [];
    const fragments: FragmentDefinitionNode[] = [];

    for (const { document } of this.documents) {
      for (const definition of document.definitions) {
        if (definition.kind === Kind.OPERATION_DEFINITION) {
          variableDefinitions.push(...(definition.variableDefinitions ?? []));
          selections.push(...definition.selectionSet.selections);
        } else if (definition.kind === Kind.FRAGMENT_DEFINITION) {
          fragments.push(definition);
        }
      }
    }

    return {
      kind: Kind.DOCUMENT,
      definitions: [
        {
          kind: Kind.OPERATION_DEFINITION,
          operation: this.operationType,
          ...(this.operationName && {
            name: { kind: Kind.NAME, value: this.operationName },
          }),
          variableDefinitions,
          selectionSet: { kind: Kind.SELECTION_SET, selections },
        },
        ...fragments,
      ],
    };
  }

  getQueryString(): string {
    return print(this.query);
  }

  get variables(): Variables {
    return Object.fromEntries(
      this.documents.flatMap(({ variables }) => Object.entries(variables)),
    );
  }
}

const mergeQueries = (operationName = ''): GraphQLQueryMerger =>
  new GraphQLQueryMerger(operationName);

export { mergeQueries };

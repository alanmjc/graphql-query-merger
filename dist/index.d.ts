import { type DocumentNode } from 'graphql';
type Variables = Record<string, unknown>;
declare class GraphQLQueryMerger {
    private readonly operationName;
    private readonly documents;
    private readonly variableNames;
    private operationType;
    constructor(operationName: string);
    push(document: string | DocumentNode, variables?: Variables): this;
    get query(): DocumentNode;
    getQueryString(): string;
    get variables(): Variables;
}
declare const mergeQueries: (operationName?: string) => GraphQLQueryMerger;
export { mergeQueries };

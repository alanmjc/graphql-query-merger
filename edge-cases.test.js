import { buildSchema, graphql } from 'graphql';
import { mergeQueries } from './src/index';

test('executes merged fragments and directives with independent variables', async () => {
  const merger = mergeQueries()
    .push(
      'query($id: Int!, $show: Boolean!) { ...F @include(if: $show) } fragment F on Query { first: item(id: $id) }',
      { id: 1, show: true },
    )
    .push(
      'query($id: Int!, $show: Boolean!) { ...F @include(if: $show) } fragment F on Query { second: item(id: $id) }',
      { id: 2, show: true },
    );

  const result = await graphql({
    schema: buildSchema('type Query { item(id: Int!): Int! }'),
    source: merger.getQueryString(),
    rootValue: { item: ({ id }) => id },
    variableValues: merger.variables,
  });

  expect(result.errors).toBeUndefined();
  expect(result.data).toEqual({ first: 1, second: 2 });
});

test.each([
  ['{ ...Missing }', /fragment.*Missing/i],
  ['{ item(id: $missing) }', /variable.*missing/i],
  ['query($id: Int, $id: Int) { item(id: $id) }', /duplicate variable/i],
  ['{ ...F } fragment F on Query { a } fragment F on Query { b }', /duplicate fragment/i],
])('rejects invalid references or duplicate definitions without changing state', (document, error) => {
  const merger = mergeQueries().push('{ first }');
  expect(() => merger.push(document)).toThrow(error);
  merger.push('query($id: Int) { second(id: $id) }', { id: 2 });
  expect(merger.variables).toEqual({ id_2: 2 });
});

test('rejects collisions with declared variables even when their value is absent', () => {
  const merger = mergeQueries();
  expect(() => merger.push('query($id: Int) { item(id: $id) }', { id_1: 1 }))
    .toThrow(/colli/i);

  merger.push('{ first }', { id_2: 1 });
  expect(() => merger.push('query($id: Int) { item(id: $id) }'))
    .toThrow(/colli/i);
  expect(merger.variables).toEqual({ id_2: 1 });
});

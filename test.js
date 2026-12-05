import { mergeQueries } from './src/index';
import { print } from 'graphql';
import gql from 'graphql-tag';

test('Combine 2 queries', () => {
  const query_1 = /* GraphQL */ `
    {
      user {
        id
        name
      }
    }
  `;

  const query_2 = /* GraphQL */ gql`
    {
      post {
        id
        title
      }
    }
  `;

  const combined = mergeQueries().push(query_1).push(query_2);

  const expected = /* GraphQL */ gql`
    {
      user {
        id
        name
      }
      post {
        id
        title
      }
    }
  `;

  expect(print(combined.query)).toBe(print(expected));
});

test('Combine 2 queries with variables', () => {
  const query_1 = /* GraphQL */ gql`
    query ($id: ID!) {
      user(id: $id) {
        id
        name
      }
    }
  `;

  const query_2 = /* GraphQL */ gql`
    query ($id: ID!) {
      post(id: $id) {
        id
        title
      }
    }
  `;

  const combined = mergeQueries().push(query_1, { id: 1 }).push(query_2, { id: 2 });

  const expected = /* GraphQL */ gql`
    query ($id_1: ID!, $id_2: ID!) {
      user(id: $id_1) {
        id
        name
      }
      post(id: $id_2) {
        id
        title
      }
    }
  `;

  expect(print(combined.query)).toBe(print(expected));
  expect(combined.variables).toEqual({ id_1: 1, id_2: 2 });
});

test('Combine 2 queries conditionally', () => {
  const combined = mergeQueries('optionalQueryName');

  combined.push(
    /* GraphQL */ `
      query ($email: String!) {
        user(email: $email) {
          id
          name
        }
      }
    `,
    { email: 'example@test.com' },
  );

  if (true) {
    combined.push(
      /* GraphQL */ `
        query ($id: ID!) {
          post(id: $id) {
            id
            title
            date
          }
        }
      `,
      { id: 10 },
    );
  }

  const expected = /* GraphQL */ gql`
    query optionalQueryName($email_1: String!, $id_2: ID!) {
      user(email: $email_1) {
        id
        name
      }
      post(id: $id_2) {
        id
        title
        date
      }
    }
  `;

  expect(print(combined.query)).toBe(print(expected));
  expect(combined.variables).toEqual({
    email_1: 'example@test.com',
    id_2: 10,
  });
});

test('Rename forward and chained fragment references independently for each document', () => {
  const document = /* GraphQL */ `
    query {
      user {
        ...UserFields
      }
    }

    fragment UserFields on User {
      id
      ...MoreFields
    }

    fragment MoreFields on User {
      name
    }
  `;
  const combined = mergeQueries().push(document).push(document);
  const expected = /* GraphQL */ gql`
    query {
      user {
        ...UserFields_1
      }
      user {
        ...UserFields_2
      }
    }

    fragment UserFields_1 on User {
      id
      ...MoreFields_1
    }

    fragment MoreFields_1 on User {
      name
    }

    fragment UserFields_2 on User {
      id
      ...MoreFields_2
    }

    fragment MoreFields_2 on User {
      name
    }
  `;

  expect(print(combined.query)).toBe(print(expected));
});

test('Rename variables in field and fragment directives', () => {
  const document = /* GraphQL */ `
    fragment DirectiveFields on User @feature(enabled: $show) {
      id @include(if: $show)
    }

    query ($show: Boolean!) {
      user @include(if: $show) {
        ...DirectiveFields @include(if: $show)
        ... on User @skip(if: $show) {
          name
        }
      }
    }
  `;
  const combined = mergeQueries()
    .push(document, { show: true })
    .push(document, { show: false });
  const expected = /* GraphQL */ gql`
    query ($show_1: Boolean!, $show_2: Boolean!) {
      user @include(if: $show_1) {
        ...DirectiveFields_1 @include(if: $show_1)
        ... on User @skip(if: $show_1) {
          name
        }
      }
      user @include(if: $show_2) {
        ...DirectiveFields_2 @include(if: $show_2)
        ... on User @skip(if: $show_2) {
          name
        }
      }
    }

    fragment DirectiveFields_1 on User @feature(enabled: $show_1) {
      id @include(if: $show_1)
    }

    fragment DirectiveFields_2 on User @feature(enabled: $show_2) {
      id @include(if: $show_2)
    }
  `;

  expect(print(combined.query)).toBe(print(expected));
  expect(combined.variables).toEqual({ show_1: true, show_2: false });
});

test('Preserve special variable names and own properties in variable values', () => {
  const value = { constructor: 'value constructor' };
  Object.defineProperty(value, '__proto__', {
    value: { marker: 'own value' },
    enumerable: true,
  });
  const variables = { constructor: value };
  Object.defineProperty(variables, '__proto__', {
    value: 'own variable',
    enumerable: true,
  });
  const combined = mergeQueries().push(
    /* GraphQL */ `
      query ($constructor: Input!, $__proto__: String!) {
        item(input: $constructor, label: $__proto__)
      }
    `,
    variables,
  );
  const expected = /* GraphQL */ gql`
    query ($constructor_1: Input!, $__proto___1: String!) {
      item(input: $constructor_1, label: $__proto___1)
    }
  `;

  expect(print(combined.query)).toBe(print(expected));
  expect(Object.keys(combined.variables).sort()).toEqual(['__proto___1', 'constructor_1']);
  expect(combined.variables.constructor_1).toBe(value);
  expect(combined.variables.__proto___1).toBe('own variable');
  expect(Object.prototype.hasOwnProperty.call(value, '__proto__')).toBe(true);
  expect(value.__proto__).toEqual({ marker: 'own value' });
  expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
});

test.each([
  ['different operation type', 'mutation { updateItem }'],
  ['no operation', 'fragment ItemFields on Item { id }'],
  ['multiple operations', 'query First { first } query Second { second }'],
])('Rejected push with %s preserves state and the next suffix', (_case, document) => {
  const combined = mergeQueries().push(
    'query ($id: ID!) { first(id: $id) }',
    { id: 'first' },
  );
  const queryBefore = print(combined.query);
  const variablesBefore = { ...combined.variables };

  expect(() => combined.push(document, { id: 'rejected' })).toThrow();
  expect(print(combined.query)).toBe(queryBefore);
  expect(combined.variables).toEqual(variablesBefore);

  combined.push('query ($id: ID!) { second(id: $id) }', { id: 'second' });
  const expected = /* GraphQL */ gql`
    query ($id_1: ID!, $id_2: ID!) {
      first(id: $id_1)
      second(id: $id_2)
    }
  `;
  expect(print(combined.query)).toBe(print(expected));
  expect(combined.variables).toEqual({ id_1: 'first', id_2: 'second' });
});

test.each([
  ['declared variable has no value', { id_2: 'extra' }],
  ['declared variable has a value', { id: 'declared', id_2: 'extra' }],
])('Reject same-push variable collisions when %s', (_case, variables) => {
  const combined = mergeQueries().push('query { first }');
  const queryBefore = print(combined.query);
  const variablesBefore = { ...combined.variables };

  expect(() =>
    combined.push('query ($id: ID) { second(id: $id) }', variables),
  ).toThrow();
  expect(print(combined.query)).toBe(queryBefore);
  expect(combined.variables).toEqual(variablesBefore);

  combined.push('query ($other: ID) { second(id: $other) }', { other: 'ok' });
  expect(combined.variables).toEqual({ other_2: 'ok' });
  expect(print(combined.query)).toBe(print(gql`
    query ($other_2: ID) {
      first
      second(id: $other_2)
    }
  `));
});

test.each([
  [
    'earlier extra variable collides with a later unvalued declaration',
    'query { first }',
    { id_2: 'extra' },
    'query ($id: ID) { second(id: $id) }',
    {},
  ],
  [
    'earlier unvalued declaration collides with a later extra variable',
    'query ($id: ID) { first(id: $id) }',
    {},
    'query { second }',
    { id_1: 'extra' },
  ],
])('Reject cross-document collision: %s', (_case, first, firstVariables, rejected, rejectedVariables) => {
  const combined = mergeQueries().push(first, firstVariables);
  const queryBefore = print(combined.query);
  const variablesBefore = { ...combined.variables };

  expect(() => combined.push(rejected, rejectedVariables)).toThrow();
  expect(print(combined.query)).toBe(queryBefore);
  expect(combined.variables).toEqual(variablesBefore);

  combined.push('query ($other: ID) { second(id: $other) }', { other: 'ok' });
  expect(combined.variables).toEqual({ ...variablesBefore, other_2: 'ok' });
  expect(print(combined.query)).toContain('$other_2');
});

test('Reject operation directives with a clear error', () => {
  const combined = mergeQueries();

  expect(() =>
    combined.push('query @custom { user { id } }'),
  ).toThrow(/directiv/i);
});

test('Reject combining subscriptions without changing the existing subscription', () => {
  const combined = mergeQueries().push(
    'subscription ($id: ID!) { first(id: $id) }',
    { id: 'first' },
  );
  const queryBefore = print(combined.query);
  const variablesBefore = { ...combined.variables };

  expect(() =>
    combined.push('subscription ($id: ID!) { second(id: $id) }', { id: 'second' }),
  ).toThrow();
  expect(print(combined.query)).toBe(queryBefore);
  expect(combined.variables).toEqual(variablesBefore);
});

test('An empty merger produces a clear error instead of an empty query', () => {
  const combined = mergeQueries();

  const emptyError = /empty|no .*?(query|operation|document)|without .*?(query|operation|document)/i;
  expect(() => combined.query).toThrow(emptyError);
  expect(() => combined.getQueryString()).toThrow(emptyError);
});

test('An empty query document produces a clear error', () => {
  expect(() => mergeQueries().push('')).toThrow(/empty|syntax|query|document/i);
});

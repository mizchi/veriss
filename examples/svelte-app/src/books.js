// The in-memory data. ?state=empty starts with no books, ?state=long adds a title that is one unbroken URL,
// ?state=unread-only marks every book unread (so the Read tab has nothing to show).
export const initialBooks = () => {
  const books = [
    {id: 1, title: 'The Pragmatic Programmer', author: 'David Thomas, Andrew Hunt', tags: ['craft', 'career'], read: false},
    {id: 2, title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann', tags: ['databases', 'distributed systems', 'architecture'], read: true},
    {id: 3, title: 'Refactoring: Improving the Design of Existing Code, Second Edition', author: 'Martin Fowler with contributions by Kent Beck', tags: ['code'], read: false},
    {id: 4, title: 'A Philosophy of Software Design', author: 'John Ousterhout', tags: ['design', 'complexity', 'modules', 'interfaces'], read: false},
  ];
  const state = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('state');
  if (state === 'empty') return [];
  if (state === 'unread-only') return books.map(b => ({...b, read: false}));
  if (state === 'long') books.unshift({id: 0, title: 'https://example.com/a/really/long/unbroken/address/that/keeps/going/without/any/spaces/at/all', author: 'Someone With A Rather Long Name, Another Coauthor', tags: ['url'], read: false});
  return books;
};

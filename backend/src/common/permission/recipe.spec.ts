import { actionOfMethod } from './recipe';

describe('actionOfMethod', () => {
  it('drops One and Many from the CRUD methods', () => {
    expect(actionOfMethod('createOne')).toBe('create');
    expect(actionOfMethod('readOne')).toBe('read');
    expect(actionOfMethod('readMany')).toBe('read');
    expect(actionOfMethod('updateOne')).toBe('update');
    expect(actionOfMethod('updateMany')).toBe('update');
    expect(actionOfMethod('deleteOne')).toBe('delete');
  });

  it('leaves every other method name as it is', () => {
    expect(actionOfMethod('sync')).toBe('sync');
    expect(actionOfMethod('readOneWithCredentialsForUser')).toBe(
      'readOneWithCredentialsForUser',
    );
    expect(actionOfMethod('reindex')).toBe('reindex');
  });
});

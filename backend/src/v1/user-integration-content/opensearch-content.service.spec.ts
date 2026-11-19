import { OpenSearchContentService } from './opensearch-content.service';

// deleteOne must pass `ignore` as a transport option (2nd argument). In the
// request params the client sends it to OpenSearch as a query parameter and
// every delete fails with "unrecognized parameter: [ignore]" - which is what
// left soft-deleted content searchable from 2026-11-02 (XDOa1gnW findings).
function buildService() {
  const client = { delete: jest.fn().mockResolvedValue({ body: {} }) };
  const logger = { logWithContext: jest.fn(), errorWithContext: jest.fn() };
  const contextService = { getLoggingContext: jest.fn().mockReturnValue({}) };
  const service = new OpenSearchContentService(
    client as any,
    logger as any,
    contextService as any,
  );
  return { service, client, logger };
}

describe('OpenSearchContentService.deleteOne', () => {
  it('deletes by id with ignore: [404] as a transport option, not a request param', async () => {
    const { service, client } = buildService();

    await service.deleteOne('content-1');

    expect(client.delete).toHaveBeenCalledTimes(1);
    const [params, options] = client.delete.mock.calls[0];
    expect(params).toEqual({ index: expect.any(String), id: 'content-1' });
    expect(params).not.toHaveProperty('ignore');
    expect(options).toEqual({ ignore: [404] });
  });

  it('logs and rethrows a real failure', async () => {
    const { service, client, logger } = buildService();
    client.delete.mockRejectedValue(new Error('cluster down'));

    await expect(service.deleteOne('content-1')).rejects.toThrow(
      'cluster down',
    );
    expect(logger.errorWithContext).toHaveBeenCalled();
  });
});

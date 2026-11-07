import { createLogs } from '../common/logger/create-logs.helper';

/**
 * MCP Log Messages
 *
 * Each log message is unique across the codebase for easy searchability.
 */
export const mcpLogs = createLogs('mcpLogs', {
  requestAuthenticated:
    'MCP request authenticated (httpMethod: $HTTP_METHOD, rpcMethod: $RPC_METHOD, tool: $TOOL_NAME)',

  requestRejected: 'MCP request rejected: $REASON',
});

import { createLogs } from '../../../common/logger/create-logs.helper';

export const helloWorldLogs = createLogs('helloWorldLogs', {
  constructorCalled: 'Constructor called',
  initializeCalled: 'Initialize called',
  validateAuthenticationCalled: 'Validate authentication called',
  validateAuthenticationSucceeded: 'Validate authentication succeeded',
  runTaskReceived: 'Run task received: $TASK_TYPE',
  runTaskRoutedStart: 'Run task routed to start',
  runTaskRoutedHelloWorld: 'Run task routed to helloworld',
  runTaskRoutedGoodbye: 'Run task routed to goodbye',
  runTaskUnknownType: 'Run task received unknown type: $TASK_TYPE',
  greetingGenerated: 'Greeting generated',
  farewellGenerated: 'Farewell generated',
  outputCreated: 'Output created for $TASK_TYPE',
});

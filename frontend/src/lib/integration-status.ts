// Shared sync_status badge styling for a user-integration, so the My
// Integrations list and the integration detail page render the exact same
// badge (text + colour + icon) and can't drift. Driven by sync_status, the
// real polling health (the separate connection `status` field is gone).

export interface IntegrationStatusBadge {
  text: string;
  classes: string;
  icon: string;
}

export function getIntegrationStatusBadge(
  syncStatus: string,
): IntegrationStatusBadge {
  switch ((syncStatus || '').toLowerCase()) {
    case 'active':
      return {
        text: 'Active',
        classes:
          'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
        icon: '✓',
      };
    case 'error':
      return {
        text: 'Error',
        classes: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
        icon: '✗',
      };
    case 'paused':
      return {
        text: 'Paused',
        classes: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200',
        icon: '⏸',
      };
    case 'reauth_required':
      return {
        text: 'Needs re-auth',
        classes:
          'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200',
        icon: '⚠',
      };
    default:
      return {
        text: syncStatus,
        classes: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200',
        icon: '●',
      };
  }
}

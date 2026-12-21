import { SlackMessage } from './slack-api';

/** The ids of the people a text mentions. */
export function mentionedUserIds(text: string): string[] {
  return [...text.matchAll(/<@([A-Z0-9]+)/g)].map((match) => {
    return match[1];
  });
}

/** What a message says, still in Slack's own markup. */
export function messageMarkup(message: SlackMessage): string {
  // Some bots only fill in the attachments
  const attachments = (message.attachments ?? []).map((attachment) => {
    const { title, text, fallback } = attachment;
    return [title, text].filter(Boolean).join('\n') || fallback;
  });
  const files = (message.files ?? []).map((file) => {
    return file.title || file.name;
  });
  return [message.text, ...attachments, ...files].filter(Boolean).join('\n');
}

/**
 * Turns Slack's markup into plain text: `<@U1>` becomes `@Ada`,
 * `<#C1|general>` becomes `#general`, and `<https://x.com|a page>` becomes
 * `a page`.
 */
export function toPlainText(
  markup: string,
  nameOf: (userId: string) => string,
): string {
  return markup
    .replace(/<([^<>]+)>/g, (_whole, inner: string) => {
      const [target, label] = inner.split('|');
      if (target.startsWith('@')) {
        return `@${label || nameOf(target.slice(1))}`;
      }
      if (target.startsWith('#')) {
        return `#${label || target.slice(1)}`;
      }
      if (target.startsWith('!')) {
        // <!here>, <!subteam^S1|@support>, <!date^1392734382^...|text>
        return label || `@${target.slice(1).split('^')[0]}`;
      }
      return label || target.replace(/^mailto:/, '');
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

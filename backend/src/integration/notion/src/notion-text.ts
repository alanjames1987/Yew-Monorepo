/** The parts of Notion's answers that hold text. */

export interface RichText {
  plain_text: string;
}

export interface NotionBlock {
  id: string;
  type: string;
  has_children: boolean;
  // The block's own content, under a key named after its type
  [type: string]: unknown;
}

export interface NotionProperty {
  type: string;
  [type: string]: unknown;
}

export function richText(parts: RichText[] | undefined): string {
  return (parts ?? [])
    .map((part) => {
      return part.plain_text;
    })
    .join('');
}

/** A block's own text, without its children. */
export function blockText(block: NotionBlock): string {
  const content = (block[block.type] ?? {}) as {
    rich_text?: RichText[];
    caption?: RichText[];
    title?: string;
    cells?: RichText[][];
    checked?: boolean;
    url?: string;
    name?: string;
  };
  switch (block.type) {
    case 'child_page':
    case 'child_database':
      return content.title ?? '';
    case 'table_row':
      return (content.cells ?? []).map(richText).join(' | ');
    case 'to_do':
      return `[${content.checked ? 'x' : ' '}] ${richText(content.rich_text)}`;
    case 'bulleted_list_item':
      return `- ${richText(content.rich_text)}`;
    case 'equation':
      return String((content as { expression?: string }).expression ?? '');
  }
  return [richText(content.rich_text), richText(content.caption), content.name]
    .filter(Boolean)
    .join('\n');
}

/** A database entry's fields as `Name: value` lines. */
export function propertyLines(
  properties: Record<string, NotionProperty>,
): string[] {
  return Object.entries(properties)
    .filter(([, property]) => {
      return property.type !== 'title';
    })
    .map(([name, property]) => {
      const value = propertyValue(property);
      return value ? `${name}: ${value}` : '';
    })
    .filter(Boolean);
}

export function pageTitle(properties: Record<string, NotionProperty>): string {
  const title = Object.values(properties).find((property) => {
    return property.type === 'title';
  });
  return richText(title?.title as RichText[]);
}

function propertyValue(property: NotionProperty): string {
  const value = property[property.type] as unknown;
  if (value === null || value === undefined) {
    return '';
  }
  switch (property.type) {
    case 'rich_text':
      return richText(value as RichText[]);
    case 'select':
    case 'status':
      return (value as { name?: string }).name ?? '';
    case 'multi_select':
      return (value as { name: string }[])
        .map(({ name }) => {
          return name;
        })
        .join(', ');
    case 'date':
      return [
        (value as { start?: string }).start,
        (value as { end?: string }).end,
      ]
        .filter(Boolean)
        .join(' to ');
    case 'people':
      return (value as { name?: string }[])
        .map(({ name }) => {
          return name;
        })
        .filter(Boolean)
        .join(', ');
    case 'number':
    case 'url':
    case 'email':
    case 'phone_number':
      return String(value);
    case 'checkbox':
      return value ? 'Yes' : 'No';
  }
  // Relations, formulas, rollups and files aren't text
  return '';
}

declare module 'unpdf' {
  interface PdfDocument {
    loadingTask: { destroy(): Promise<void> };
  }

  export function getDocumentProxy(source: Uint8Array): Promise<PdfDocument>;

  export function extractText(
    pdf: PdfDocument,
  ): Promise<{ totalPages: number; text: string[] }>;

  export function extractFormFields(
    pdf: PdfDocument,
  ): Promise<{ name: string; type: string; value: string | null }[]>;
}

/**
 * One field of an integration's setup form, as its manifest declares it
 * (controlFlow for each connection, configFlow for the integration type).
 */
export interface IntegrationFormField {
  name: string;
  // text, email, url, number, password, link or boolean
  type: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  helpText?: string;
  errorMessage?: string;
  default?: boolean | string | number;
  // Kept secret: never sent back to the browser once saved
  redacted?: boolean;
  // link fields only
  url?: string;
  openInNewTab?: boolean;
  buttonText?: string;
}

/** What the form collects: checkboxes as booleans, everything else as text. */
export type IntegrationFormData = Record<string, string | boolean>;

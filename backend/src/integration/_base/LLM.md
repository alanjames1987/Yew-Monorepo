I'm building a data aggregator that use specific integrations to pull in data from different sources. I have an integration for each source.

Here is an example of an integration class.

```
export abstract class BaseTask {
  type: string;
  payload: any;

  constructor(config: { type: string; payload: any }) {
    const { type, payload } = config;
    this.type = type;
    this.payload = payload;
  }
}

// the contents of this class should be directly usable by the task runner
// to insert the data into the search index
export class BaseTaskOutput {
  // standard HTTP status code to indicate success or failure
  code: number;

  name: string;
  content: string;
  // TODO: add more fields
  // like the date the record / file was created

  constructor(config?: BaseTaskOutput) {
    // setting code to 0 by default
    // this makes sure that we don't get a 200 by default
    this.code = config?.code || 0;
    this.name = config?.name || '';
    this.content = config?.content || '';
  }
}

export abstract class BaseTaskResult {
  // processed documents, messages, etc.
  output: any[];

  // optional: follow-up tasks like subdirectories or files
  tasks?: BaseTask[];

  // TODO: possibly add other fields
  // like metadata, timing, file stats, etc.

  constructor() {
    this.output = [];
    this.tasks = [];
  }
}

export abstract class BaseAuthCredentials {
  [key: string]: string | number;
}

export abstract class BaseIntegration {
  private credentials: any;

  constructor(credentials: any) {
    this.credentials = credentials;
  }

  /** Validate the provided credentials */
  abstract validateAuthentication(): Promise<boolean>;

  /** Called once when integration is first configured */
  async initialize(): Promise<void> {
    // Optional: override if your integration needs setup (e.g., establish connections)
  }

  /**
   * Run a task against the integration.
   * This can return raw payloads, pages, or queued items.
   */
  abstract runTask(task: BaseTask): Promise<BaseTaskResult>;

  /** Optional: clean-up logic or disconnect */
  async shutdown(): Promise<void> {
    // Override for things like closing FTP connections, etc.
  }

  /** Utility to get auth key */
  getCredential(key: string): string | number | undefined {
    return this.credentials[key];
  }
}
```

Each integration defines its UI for initiation with a manifest.json file. Here is the language spec.

```
/**
 * INTEGRATION DEFINITION LANGUAGE (DSL)
 * A simplified JSON-based language for defining integration UIs
 *
 * This combines the best ideas from Home Assistant and n8n
 */

// ============================================================================
// PART 1: FIELD TYPES - The Basic Building Blocks
// ============================================================================

const FIELD_TYPES = {

  // TEXT INPUTS
  text: {
    description: "Single line text input",
    example: {
      type: "text",
      label: "Username",
      placeholder: "Enter username",
      default: "",
      required: true,
      autocomplete: "username"  // Browser autocomplete hint
    }
  },

  password: {
    description: "Password input (hidden text)",
    example: {
      type: "password",
      label: "Password",
      required: true,
      autocomplete: "current-password"
    }
  },

  textarea: {
    description: "Multi-line text input",
    example: {
      type: "textarea",
      label: "Description",
      rows: 5,
      placeholder: "Enter detailed description..."
    }
  },

  email: {
    description: "Email input with validation",
    example: {
      type: "email",
      label: "Email Address",
      required: true,
      autocomplete: "email"
    }
  },

  url: {
    description: "URL input with validation",
    example: {
      type: "url",
      label: "Website",
      placeholder: "https://example.com"
    }
  },

  // NUMBERS
  number: {
    description: "Numeric input",
    example: {
      type: "number",
      label: "Port",
      default: 8080,
      min: 1,
      max: 65535,
      step: 1
    }
  },

  slider: {
    description: "Visual slider for numeric values",
    example: {
      type: "slider",
      label: "Brightness",
      min: 0,
      max: 100,
      step: 5,
      default: 50,
      unit: "%"
    }
  },

  // BOOLEAN
  boolean: {
    description: "True/false toggle",
    example: {
      type: "boolean",
      label: "Enable SSL",
      default: true
    }
  },

  // SELECTION
  select: {
    description: "Dropdown menu (single choice)",
    example: {
      type: "select",
      label: "Device Type",
      required: true,
      options: [
        { value: "light", label: "💡 Light" },
        { value: "switch", label: "🔌 Switch" },
        { value: "sensor", label: "📊 Sensor" }
      ],
      default: "light"
    }
  },

  multiselect: {
    description: "Multiple choice selection",
    example: {
      type: "multiselect",
      label: "Select Rooms",
      options: [
        { value: "living_room", label: "Living Room" },
        { value: "bedroom", label: "Bedroom" },
        { value: "kitchen", label: "Kitchen" }
      ],
      default: []
    }
  },

  radio: {
    description: "Radio buttons (mutually exclusive options)",
    example: {
      type: "radio",
      label: "Connection Type",
      options: [
        { value: "wifi", label: "WiFi" },
        { value: "ethernet", label: "Ethernet" }
      ],
      default: "wifi"
    }
  },

  // DATE & TIME
  date: {
    description: "Date picker",
    example: {
      type: "date",
      label: "Start Date",
      default: "2025-01-01"
    }
  },

  time: {
    description: "Time picker",
    example: {
      type: "time",
      label: "Start Time",
      default: "08:00"
    }
  },

  datetime: {
    description: "Date and time picker",
    example: {
      type: "datetime",
      label: "Scheduled Time",
      default: "2025-01-01T08:00:00"
    }
  },

  duration: {
    description: "Time duration picker",
    example: {
      type: "duration",
      label: "Timeout",
      default: {
        hours: 0,
        minutes: 5,
        seconds: 0
      }
    }
  },

  // COLOR
  color: {
    description: "Color picker",
    example: {
      type: "color",
      label: "Default Color",
      default: "#FF5733"
    }
  },

  // ADVANCED
  json: {
    description: "JSON editor for structured data",
    example: {
      type: "json",
      label: "Advanced Configuration",
      default: {},
      schema: {  // Optional JSON schema for validation
        type: "object",
        properties: {
          timeout: { type: "number" }
        }
      }
    }
  },

  code: {
    description: "Code editor with syntax highlighting",
    example: {
      type: "code",
      label: "Custom Script",
      language: "javascript",  // javascript, python, json, yaml
      default: "// Enter code here"
    }
  },

  file: {
    description: "File upload",
    example: {
      type: "file",
      label: "Configuration File",
      accept: ".json,.yaml",  // Accepted file types
      maxSize: 5242880  // 5MB in bytes
    }
  }
};

// ============================================================================
// PART 2: VALIDATION RULES
// ============================================================================

const VALIDATION_RULES = {

  // Required field
  required: {
    example: {
      type: "text",
      label: "Username",
      required: true,  // Field must have a value
      errorMessage: "Username is required"  // Optional custom error
    }
  },

  // Pattern matching (regex)
  pattern: {
    example: {
      type: "text",
      label: "IP Address",
      pattern: "^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$",
      errorMessage: "Please enter a valid IP address"
    }
  },

  // Min/max length for strings
  length: {
    example: {
      type: "text",
      label: "Password",
      minLength: 8,
      maxLength: 64,
      errorMessage: "Password must be 8-64 characters"
    }
  },

  // Min/max for numbers
  range: {
    example: {
      type: "number",
      label: "Age",
      min: 18,
      max: 120,
      errorMessage: "Age must be between 18 and 120"
    }
  },

  // Custom validation function (evaluated on backend)
  custom: {
    example: {
      type: "text",
      label: "Custom Field",
      validate: "validateCustomField"  // References a backend function
    }
  }
};

// ============================================================================
// PART 3: CONDITIONAL FIELDS (Show/Hide Based on Other Fields)
// ============================================================================

const CONDITIONAL_EXAMPLES = {

  // Simple condition: show field if another field has specific value
  simpleCondition: {
    device_type: {
      type: "select",
      label: "Device Type",
      options: [
        { value: "light", label: "Light" },
        { value: "sensor", label: "Sensor" }
      ]
    },
    brightness: {
      type: "slider",
      label: "Brightness",
      min: 0,
      max: 100,
      // Only show if device_type is "light"
      condition: {
        field: "device_type",
        equals: "light"
      }
    }
  },

  // Multiple conditions
  multipleConditions: {
    enable_feature: {
      type: "boolean",
      label: "Enable Advanced Feature"
    },
    device_type: {
      type: "select",
      label: "Device Type",
      options: [
        { value: "light", label: "Light" },
        { value: "sensor", label: "Sensor" }
      ]
    },
    advanced_settings: {
      type: "json",
      label: "Advanced Settings",
      // Show if enable_feature is true AND device_type is light
      condition: {
        and: [
          { field: "enable_feature", equals: true },
          { field: "device_type", equals: "light" }
        ]
      }
    }
  },

  // OR condition
  orCondition: {
    protocol: {
      type: "select",
      label: "Protocol",
      options: [
        { value: "http", label: "HTTP" },
        { value: "https", label: "HTTPS" },
        { value: "mqtt", label: "MQTT" }
      ]
    },
    certificate: {
      type: "file",
      label: "SSL Certificate",
      // Show if protocol is https OR mqtt
      condition: {
        or: [
          { field: "protocol", equals: "https" },
          { field: "protocol", equals: "mqtt" }
        ]
      }
    }
  }
};

// ============================================================================
// PART 4: COMPLETE INTEGRATION EXAMPLE
// ============================================================================

const COMPLETE_INTEGRATION_EXAMPLE = {
  id: "smart_thermostat",
  name: "Smart Thermostat",
  version: "1.0.0",
  description: "Connect and control your smart thermostat",
  icon: "thermometer",  // Icon identifier

  // Configuration flow definition
  configFlow: {
    version: 1,

    // Multiple steps
    steps: {

      // Step 1: Connection details
      connection: {
        title: "Connect to Device",
        description: "Enter your thermostat connection details",

        fields: {
          connection_type: {
            type: "radio",
            label: "Connection Type",
            required: true,
            options: [
              { value: "local", label: "Local Network" },
              { value: "cloud", label: "Cloud API" }
            ],
            default: "local"
          },

          // Local connection fields
          ip_address: {
            type: "text",
            label: "IP Address",
            placeholder: "192.168.1.100",
            required: true,
            pattern: "^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$",
            errorMessage: "Invalid IP address",
            condition: {
              field: "connection_type",
              equals: "local"
            }
          },

          port: {
            type: "number",
            label: "Port",
            default: 8080,
            min: 1,
            max: 65535,
            condition: {
              field: "connection_type",
              equals: "local"
            }
          },

          // Cloud connection fields
          api_key: {
            type: "password",
            label: "API Key",
            required: true,
            placeholder: "Enter your API key",
            condition: {
              field: "connection_type",
              equals: "cloud"
            }
          },

          api_endpoint: {
            type: "url",
            label: "API Endpoint",
            default: "https://api.thermostat.com",
            condition: {
              field: "connection_type",
              equals: "cloud"
            }
          }
        },

        // What happens after this step
        nextStep: "settings"
      },

      // Step 2: Configuration settings
      settings: {
        title: "Device Settings",
        description: "Configure your thermostat preferences",

        fields: {
          device_name: {
            type: "text",
            label: "Device Name",
            placeholder: "Living Room Thermostat",
            required: true
          },

          temperature_unit: {
            type: "select",
            label: "Temperature Unit",
            required: true,
            options: [
              { value: "celsius", label: "Celsius (°C)" },
              { value: "fahrenheit", label: "Fahrenheit (°F)" }
            ],
            default: "celsius"
          },

          default_temp: {
            type: "slider",
            label: "Default Temperature",
            min: 10,
            max: 30,
            step: 0.5,
            default: 20,
            unit: "°C"
          },

          update_interval: {
            type: "number",
            label: "Update Interval",
            description: "How often to check for updates (seconds)",
            default: 60,
            min: 10,
            max: 3600,
            unit: "seconds"
          },

          eco_mode: {
            type: "boolean",
            label: "Enable Eco Mode",
            description: "Automatically optimize for energy savings",
            default: false
          },

          schedule: {
            type: "json",
            label: "Heating Schedule",
            description: "Advanced: Define custom heating schedule",
            default: {},
            condition: {
              field: "eco_mode",
              equals: false
            }
          }
        },

        // No nextStep means this is the final step
        nextStep: null
      }
    }
  },

  // Options flow for reconfiguration after setup
  optionsFlow: {
    steps: {
      modify: {
        title: "Modify Settings",
        fields: {
          device_name: {
            type: "text",
            label: "Device Name",
            required: true
          },

          update_interval: {
            type: "slider",
            label: "Update Interval",
            min: 10,
            max: 3600,
            step: 10,
            default: 60,
            unit: "seconds"
          },

          eco_mode: {
            type: "boolean",
            label: "Enable Eco Mode",
            default: false
          }
        }
      }
    }
  }
};

// ============================================================================
// PART 5: FIELD GROUPING & SECTIONS
// ============================================================================

const SECTIONS_EXAMPLE = {
  fields: {
    // Basic section
    basic_info: {
      type: "section",
      label: "Basic Information",
      description: "Enter basic device details",
      collapsed: false,  // Whether section starts collapsed

      fields: {
        name: {
          type: "text",
          label: "Name",
          required: true
        },
        description: {
          type: "textarea",
          label: "Description"
        }
      }
    },

    // Advanced section (collapsed by default)
    advanced: {
      type: "section",
      label: "Advanced Settings",
      description: "Optional advanced configuration",
      collapsed: true,

      fields: {
        timeout: {
          type: "number",
          label: "Timeout",
          default: 30
        },
        retry_count: {
          type: "number",
          label: "Retry Count",
          default: 3
        }
      }
    }
  }
};

// Export examples
module.exports = {
  FIELD_TYPES,
  VALIDATION_RULES,
  CONDITIONAL_EXAMPLES,
  COMPLETE_INTEGRATION_EXAMPLE,
  SECTIONS_EXAMPLE
};
```

I need to build an API to initiate the integration now and tie it to a specific user.

I want some help with this.

I imagine I need another API / collection called `user_integration` with the following structure.

```
{
  user_id: String,
  integration_domain: String (the file path of the integration)
  data: {
    ????
  }
}
```

Since each integration requires a different set of credentials I am unsure what shape `data` should be. It is not practical for each integration to have its own collection, because I might eventually have thousands of integrations.

`data` will sometimes have to store refresh tokens and access tokens, sometimes it will store a URL, sometimes it will store time intervals, maybe username and passwords.

I am inspired by other projects like N8N and how they built integrations.

I want you to give me advice on how to model this structure to store an integration.
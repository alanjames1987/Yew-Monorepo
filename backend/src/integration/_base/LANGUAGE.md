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
    description: "Password input (hidden text). Always redacted: its stored value is never returned by the API (see CREDENTIAL VISIBILITY below).",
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

// ----------------------------------------------------------------------------
// CREDENTIAL VISIBILITY - the `redacted` field property (m63qIzLZ)
// ----------------------------------------------------------------------------
//
// Every controlFlow value is stored in the user-integration's `credentials`.
// When the API returns a user-integration (GET / PATCH responses), it returns
// `credentials` so the Edit Settings form can prefill them. This is FAIL
// CLOSED - a key is included only when it is declared as a controlFlow field
// (by `name`). Keys that are not declared - OAuth access/refresh tokens
// written by the OAuth flow, internal keys - are never returned. `link`
// fields store nothing.
//
// A declared field is REDACTED when it is `type: "password"` (always) or sets
// `redacted: true`. A redacted field is never included in `credentials`;
// if it holds a value, its name is listed in the response's `redacted`
// array instead, so the UI can mark it ("saved - leave blank to keep").
// There is no placeholder value - every value in `credentials` is real, and
// a key a client doesn't send back on PATCH just means "unchanged".
//
// Forgetting `redacted` on a password field is safe; forgetting it on a
// sensitive NON-password field is not - mark those explicitly:

const REDACTED_FIELD_EXAMPLE = {
  type: "text",
  name: "privateFeedUrl",
  label: "Private Feed URL",
  helpText: "Contains an access token in the query string",
  redacted: true  // Never returned by the API, even though it's a text field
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
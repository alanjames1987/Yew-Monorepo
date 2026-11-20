import { BadRequestException } from '@nestjs/common';

import { Transform } from 'class-transformer';

import {
  BOOLEAN_VALUE_OPTIONS_TRUE,
  BOOLEAN_VALUE_OPTIONS_FALSE,
  BOOLEAN_VALUE_OPTIONS,
  SORT_VALUE_OPTIONS_ASC,
  SORT_VALUE_OPTIONS_DESC,
  SORT_VALUE_OPTIONS,
} from './enums';

// trim - strip leading/trailing whitespace from string inputs server-side,
// so clients don't have to and stored values are always clean. No-op for
// non-strings (numbers, undefined, null), so it's safe on any field.
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value), {
    toClassOnly: true,
  });

// boolean

export const transformValueToBoolean = (value: any): boolean => {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    value = value.trim().toLowerCase();

    if (BOOLEAN_VALUE_OPTIONS_TRUE.includes(value)) {
      return true;
    }

    if (BOOLEAN_VALUE_OPTIONS_FALSE.includes(value)) {
      return false;
    }
  }

  throw new Error(`Invalid boolean value: ${value}`);
};

export const ToBoolean = () => {
  const toPlain = Transform(
    ({ value }) => {
      return value;
    },
    {
      toPlainOnly: true,
    },
  );
  const toClass = (target: any, key: string) => {
    return Transform(
      ({ obj }) => {
        try {
          return transformValueToBoolean(obj[key]);
        } catch (e) {
          throw new BadRequestException([
            `${key} must be one of the following values: ${BOOLEAN_VALUE_OPTIONS.join(
              ', ',
            )}`,
          ]);
        }
      },
      {
        toClassOnly: true,
      },
    )(target, key);
  };
  return function (target: any, key: string) {
    toPlain(target, key);
    toClass(target, key);
  };
};

// sort

export const transformValueToSort = (value: string): number => {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === 'string') {
    value = value.trim().toLowerCase();

    if (SORT_VALUE_OPTIONS_ASC.includes(value)) {
      return 1;
    }

    if (SORT_VALUE_OPTIONS_DESC.includes(value)) {
      return -1;
    }
  }

  throw new Error(`Invalid sort value: ${value}`);
};

export const ToSort = () => {
  const toPlain = Transform(
    ({ value }) => {
      return value;
    },
    {
      toPlainOnly: true,
    },
  );
  const toClass = (target: any, key: string) => {
    return Transform(
      ({ obj }) => {
        try {
          return transformValueToSort(obj[key]);
        } catch (e) {
          throw new BadRequestException([
            `${key} must be one of the following values: ${SORT_VALUE_OPTIONS.join(
              ', ',
            )}`,
          ]);
        }
      },
      {
        toClassOnly: true,
      },
    )(target, key);
  };
  return function (target: any, key: string) {
    toPlain(target, key);
    toClass(target, key);
  };
};

// date

export const transformValueToDate = (value: any): Date => {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (value instanceof Date) {
    return value;
  }

  if (typeof value === 'number' && !isNaN(value)) {
    return new Date(value);
  }

  if (typeof value === 'string') {
    // A digits-only string is epoch milliseconds (the querystring form);
    // anything else is a date string such as ISO 8601. parseInt() on an ISO
    // string stops at the first '-', so '2026-01-01' used to become 2026ms
    // after the epoch (1970) instead of failing or parsing correctly.
    const date = /^-?\d+$/.test(value.trim())
      ? new Date(parseInt(value, 10))
      : new Date(value);

    // check if the date is valid
    if (!isNaN(date.getTime())) {
      return date;
    }
  }

  throw new Error(`Invalid date value: ${value}`);
};

export const ToDate = () => {
  const toPlain = Transform(
    ({ value }) => {
      return value;
    },
    {
      toPlainOnly: true,
    },
  );
  const toClass = (target: any, key: string) => {
    return Transform(
      ({ obj }) => {
        try {
          return transformValueToDate(obj[key]);
        } catch (e) {
          throw new BadRequestException([`${key} must be a valid date`]);
        }
      },
      {
        toClassOnly: true,
      },
    )(target, key);
  };
  return function (target: any, key: string) {
    toPlain(target, key);
    toClass(target, key);
  };
};

import { Injectable, OnModuleInit } from '@nestjs/common';
import * as promClient from 'prom-client';
import { StatsD } from 'hot-shots';

@Injectable()
export class CustomMetricsService implements OnModuleInit {
  private readonly register: promClient.Registry;
  private readonly dogstatsd: StatsD;

  // Metric storage
  private counters: Map<string, promClient.Counter> = new Map();
  private gauges: Map<string, promClient.Gauge> = new Map();
  private histograms: Map<string, promClient.Histogram> = new Map();
  private summaries: Map<string, promClient.Summary> = new Map();

  constructor() {
    // Initialize Prometheus registry
    this.register = new promClient.Registry();

    // Add default metrics (CPU, memory, etc.)
    promClient.collectDefaultMetrics({
      register: this.register,
      prefix: 'yew_backend_',
    });

    // Initialize DogStatsD client for Datadog
    this.dogstatsd = new StatsD({
      host: process.env.DD_AGENT_HOST || 'localhost',
      port: parseInt(process.env.DD_DOGSTATSD_PORT || '8125'),
      prefix: 'yew.backend.',
      globalTags: {
        service: process.env.SERVICE_NAME || 'yew-backend',
        env: process.env.NODE_ENV || 'development',
      },
    });
  }

  onModuleInit() {
    console.log('CustomMetricsService initialized');
  }

  /**
   * Get the Prometheus registry for /metrics endpoint
   */
  getRegister(): promClient.Registry {
    return this.register;
  }

  /**
   * Increment a counter
   * @param name - Metric name
   * @param labels - Metric labels
   * @param value - Value to increment by (default: 1)
   */
  incrementCounter(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    // Prometheus
    if (!this.counters.has(name)) {
      const counter = new promClient.Counter({
        name,
        help: `Counter for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.counters.set(name, counter);
    }

    const counter = this.counters.get(name)!;
    if (labels) {
      counter.inc(labels, value);
    } else {
      counter.inc(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.increment(ddName, value, labels);
  }

  /**
   * Set a gauge to a specific value
   * @param name - Metric name
   * @param value - Value to set
   * @param labels - Metric labels
   */
  setGauge(
    name: string,
    value: number,
    labels?: Record<string, string>,
  ): void {
    // Prometheus
    if (!this.gauges.has(name)) {
      const gauge = new promClient.Gauge({
        name,
        help: `Gauge for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.gauges.set(name, gauge);
    }

    const gauge = this.gauges.get(name)!;
    if (labels) {
      gauge.set(labels, value);
    } else {
      gauge.set(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.gauge(ddName, value, labels);
  }

  /**
   * Increment a gauge
   * @param name - Metric name
   * @param labels - Metric labels
   * @param value - Value to increment by (default: 1)
   */
  incrementGauge(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    if (!this.gauges.has(name)) {
      const gauge = new promClient.Gauge({
        name,
        help: `Gauge for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.gauges.set(name, gauge);
    }

    const gauge = this.gauges.get(name)!;
    if (labels) {
      gauge.inc(labels, value);
    } else {
      gauge.inc(value);
    }

    // Datadog doesn't have increment for gauges, we need to track state
    // For now, just send the increment as a counter
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.increment(ddName, value, labels);
  }

  /**
   * Decrement a gauge
   * @param name - Metric name
   * @param labels - Metric labels
   * @param value - Value to decrement by (default: 1)
   */
  decrementGauge(
    name: string,
    labels?: Record<string, string>,
    value: number = 1,
  ): void {
    if (!this.gauges.has(name)) {
      const gauge = new promClient.Gauge({
        name,
        help: `Gauge for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        registers: [this.register],
      });
      this.gauges.set(name, gauge);
    }

    const gauge = this.gauges.get(name)!;
    if (labels) {
      gauge.dec(labels, value);
    } else {
      gauge.dec(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.decrement(ddName, value, labels);
  }

  /**
   * Record a histogram observation
   * @param name - Metric name
   * @param value - Observed value
   * @param labels - Metric labels
   * @param buckets - Custom buckets (optional)
   */
  recordHistogram(
    name: string,
    value: number,
    labels?: Record<string, string>,
    buckets?: number[],
  ): void {
    // Prometheus
    if (!this.histograms.has(name)) {
      const histogram = new promClient.Histogram({
        name,
        help: `Histogram for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        buckets: buckets || [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10],
        registers: [this.register],
      });
      this.histograms.set(name, histogram);
    }

    const histogram = this.histograms.get(name)!;
    if (labels) {
      histogram.observe(labels, value);
    } else {
      histogram.observe(value);
    }

    // Datadog
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.histogram(ddName, value, labels);
  }

  /**
   * Record a summary observation
   * @param name - Metric name
   * @param value - Observed value
   * @param labels - Metric labels
   */
  recordSummary(
    name: string,
    value: number,
    labels?: Record<string, string>,
  ): void {
    // Prometheus
    if (!this.summaries.has(name)) {
      const summary = new promClient.Summary({
        name,
        help: `Summary for ${name}`,
        labelNames: labels ? Object.keys(labels) : [],
        percentiles: [0.5, 0.9, 0.95, 0.99],
        registers: [this.register],
      });
      this.summaries.set(name, summary);
    }

    const summary = this.summaries.get(name)!;
    if (labels) {
      summary.observe(labels, value);
    } else {
      summary.observe(value);
    }

    // Datadog (use histogram for summaries)
    const ddName = name.replace(/_/g, '.');
    this.dogstatsd.histogram(ddName, value, labels);
  }

  /**
   * Time a function execution and record as histogram
   * @param name - Metric name
   * @param fn - Function to time
   * @param labels - Metric labels
   */
  async timeAsync<T>(
    name: string,
    fn: () => Promise<T>,
    labels?: Record<string, string>,
  ): Promise<T> {
    const startTime = Date.now();

    try {
      const result = await fn();
      const duration = (Date.now() - startTime) / 1000; // Convert to seconds

      this.recordHistogram(name, duration, labels);

      return result;
    } catch (error) {
      const duration = (Date.now() - startTime) / 1000;

      // Record with error label
      this.recordHistogram(name, duration, {
        ...labels,
        status: 'error',
      });

      throw error;
    }
  }

  /**
   * Close connections (cleanup)
   */
  close(): void {
    this.dogstatsd.close();
  }
}

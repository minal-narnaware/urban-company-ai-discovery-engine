/**
 * Base Source Connector Interface
 * All connectors implement checkReadiness() and retrieve(options).
 * Failures, rate limits, and unconfigured credentials are reported honestly—never faked.
 */
export class BaseConnector {
  constructor({ id, name, category, accessMode, description }) {
    this.id = id;
    this.name = name;
    this.category = category;
    this.accessMode = accessMode;
    this.description = description;
  }

  async checkReadiness() {
    return {
      status: 'not_configured',
      message: 'Readiness check not implemented',
    };
  }

  async retrieve(_options = {}) {
    return {
      status: 'failed',
      records: [],
      rejected: [],
      count: 0,
      error: 'retrieve() not implemented',
      timestamp: new Date().toISOString(),
    };
  }
}

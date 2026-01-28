/**
 * Since utility for CKB time locks
 * Based on: https://github.com/nervosnetwork/ckb-js-vm/pull/97
 *
 * Since value format (64-bit):
 * - Bit 63: Lock type flag (0 = absolute, 1 = relative)
 * - Bits 62-61: Metric type (00 = block number, 01 = epoch, 10 = timestamp)
 * - Bits 55-0: Value
 */

// Constants for since value manipulation
export const LOCK_TYPE_FLAG = 1n << 63n;
export const METRIC_TYPE_FLAG_MASK = 0x6000_0000_0000_0000n;
export const VALUE_MASK = 0x00ff_ffff_ffff_ffffn;
export const LOCK_BY_BLOCK_NUMBER = 0x0000_0000_0000_0000n;
export const LOCK_BY_EPOCH = 0x2000_0000_0000_0000n;
export const LOCK_BY_TIMESTAMP = 0x4000_0000_0000_0000n;

export class Since {
  constructor(public readonly value: bigint) {}

  /**
   * Create a since value from block number
   * @param n Block number
   * @param absolute If true, absolute block number; if false, relative
   */
  static fromBlockNumber(n: bigint, absolute: boolean): Since {
    let value = n & VALUE_MASK;
    value |= LOCK_BY_BLOCK_NUMBER;
    if (!absolute) value |= LOCK_TYPE_FLAG;
    return new Since(value);
  }

  /**
   * Create a since value from timestamp
   * @param ts Timestamp in seconds
   * @param absolute If true, absolute timestamp; if false, relative
   */
  static fromTimestamp(ts: bigint, absolute: boolean): Since {
    let value = (ts & VALUE_MASK) | LOCK_BY_TIMESTAMP;
    if (!absolute) value |= LOCK_TYPE_FLAG;
    return new Since(value);
  }

  /**
   * Create a since from raw bigint value
   */
  static fromRaw(value: bigint): Since {
    return new Since(value);
  }

  /**
   * Check if this is an absolute time lock
   */
  isAbsolute(): boolean {
    return (this.value & LOCK_TYPE_FLAG) === 0n;
  }

  /**
   * Check if this is a relative time lock
   */
  isRelative(): boolean {
    return !this.isAbsolute();
  }

  /**
   * Get the metric type (block number, epoch, or timestamp)
   */
  getMetricType(): "block" | "epoch" | "timestamp" {
    const metricFlag = this.value & METRIC_TYPE_FLAG_MASK;
    if (metricFlag === LOCK_BY_BLOCK_NUMBER) return "block";
    if (metricFlag === LOCK_BY_EPOCH) return "epoch";
    if (metricFlag === LOCK_BY_TIMESTAMP) return "timestamp";
    return "block"; // default
  }

  /**
   * Get the raw value (without flags)
   */
  getRawValue(): bigint {
    return this.value & VALUE_MASK;
  }

  /**
   * Compare two since values
   * Returns true if this >= other (deadline has passed)
   * Only comparable if same type (absolute/relative) and same metric
   */
  gte(other: Since): boolean {
    // Must be same lock type (absolute/relative)
    if (this.isAbsolute() !== other.isAbsolute()) {
      return false;
    }

    // Must be same metric type
    const thisMetric = this.value & METRIC_TYPE_FLAG_MASK;
    const otherMetric = other.value & METRIC_TYPE_FLAG_MASK;
    if (thisMetric !== otherMetric) {
      return false;
    }

    // Compare values
    const thisValue = this.value & VALUE_MASK;
    const otherValue = other.value & VALUE_MASK;
    return thisValue >= otherValue;
  }

  /**
   * Convert to bigint for storage
   */
  toBigInt(): bigint {
    return this.value;
  }
}

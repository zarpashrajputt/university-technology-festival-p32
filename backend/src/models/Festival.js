'use strict';

const mongoose = require('mongoose');

/**
 * Singleton festival configuration (key: "main").
 * - firstDate: UTC instant of 00:00 Asia/Pakistan on the first festival
 *   date. The festival runs 3 consecutive days from there. Every event
 *   closing time must be strictly before this instant.
 * - clock: the stored festival clock. ALL state logic uses this value,
 *   never real time. It can only advance to a strictly later date-time.
 * - datesLocked: set permanently on first publication of any event.
 * - constraintVersion: incremented inside every constraint-critical
 *   transaction so concurrent transactions write a common document,
 *   conflict, and retry rather than both committing a violation.
 */
const festivalSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'main' },
    profileId: { type: String, required: true, default: 'P32' },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    firstDate: { type: Date, required: true },
    clock: { type: Date, required: true },
    datesLocked: { type: Boolean, required: true, default: false },
    constraintVersion: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Festival || mongoose.model('Festival', festivalSchema);

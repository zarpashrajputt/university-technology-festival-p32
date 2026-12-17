'use strict';

const mongoose = require('mongoose');
const { FORMATS, EVENT_CODE_PATTERN } = require('../utils/validation');

const eventSchema = new mongoose.Schema(
  {
    // Unique and immutable once created.
    code: {
      type: String,
      required: true,
      unique: true,
      index: true,
      match: [EVENT_CODE_PATTERN, 'Event code may contain only uppercase letters and digits.'],
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    format: { type: String, required: true, enum: FORMATS },
    capacity: {
      type: Number,
      required: true,
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 1 && v <= 22,
        message: 'Capacity must be a whole number between 1 and 22.',
      },
    },
    fee: {
      type: Number,
      required: true,
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0 && v <= 6500,
        message: 'Fee must be a whole number of PKR between 0 and 6500.',
      },
    },
    // Registration window [openingAt, closingAt), stored as UTC Dates.
    openingAt: { type: Date, required: true },
    closingAt: { type: Date, required: true },
    // Publication status is stored; Upcoming/Open/Closed is computed.
    publicationStatus: {
      type: String,
      required: true,
      enum: ['Draft', 'Published'],
      default: 'Draft',
      index: true,
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

eventSchema.index({ publicationStatus: 1, format: 1, fee: 1 });

eventSchema.pre('validate', function preventCodeChange(next) {
  if (!this.isNew && this.isModified('code')) {
    return next(new Error('Event code is immutable and cannot be changed.'));
  }
  return next();
});

module.exports = mongoose.models.Event || mongoose.model('Event', eventSchema);

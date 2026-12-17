'use strict';

const mongoose = require('mongoose');
const { ROLES, DIVISIONS } = require('../utils/validation');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    // Stored trimmed + lower-cased; the unique index therefore enforces
    // case-insensitive uniqueness across ALL roles.
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      index: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ROLES, index: true },
    // Participants always have a university and division; organizer/judge
    // accounts created by the admin may have a university and no division.
    university: { type: String, trim: true, maxlength: 300, default: null },
    division: { type: String, enum: [...DIVISIONS, null], default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
